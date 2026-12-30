import { useQuery, useQueryClient } from '@tanstack/react-query'

import {
	dropPlan,
	finishCook,
	getPlan,
	listCooked,
	listInProgress,
	planCook,
	startCook,
	unfinishCook,
	updateCooking,
} from '@/lib/cooking/server'

import { groceryCountKey } from '../groceries/added'
import { groceriesSettled } from '../groceries/use-next-grocery'
import { cookingKey } from './use-ticks'

export type Plan = { skipped: string[]; plannedAt: Date }

// Also read again when groceries are ticked: food bought for a recipe puts it in
// progress.
export const plansKey = ['plans'] as const

const planKey = (recipeId: string) => [...plansKey, 'recipe', recipeId]

// Whether a recipe is in progress, and what's skipped for it while it is.
export function usePlan(recipeId: string, enabled: boolean) {
	return useQuery({
		queryKey: planKey(recipeId),
		// Read before a change lands, it would show without it, and the next
		// change would be made on top of that.
		queryFn: async () => {
			await last

			return getPlan({ data: { recipeId } })
		},
		enabled,
		staleTime: 0,
	})
}

// Every recipe in progress, for home, which may have read them with its page.
export function useInProgress(
	enabled: boolean,
	read?: Awaited<ReturnType<typeof listInProgress>>,
) {
	return useQuery({
		queryKey: [...plansKey, 'in-progress'],
		queryFn: () => listInProgress(),
		initialData: read,
		enabled,
		staleTime: 0,
	})
}

// The last meals cooked.
export function useCooked(enabled: boolean) {
	return useQuery({
		queryKey: [...plansKey, 'cooked'],
		queryFn: () => listCooked(),
		enabled,
		staleTime: 0,
	})
}

// Each change to a plan says all that's skipped, so they reach the server in the
// order made.
let last: Promise<unknown> = Promise.resolve()

// Putting a recipe in progress and taking it off. The recipe's own plan changes
// at once, so its pill counts right while the write lands; home's list
// catches up after.
export function usePlanWrites() {
	const client = useQueryClient()

	const refresh = () =>
		Promise.all([
			client.invalidateQueries({ queryKey: plansKey }),
			client.invalidateQueries({ queryKey: cookingKey }),
			// A recipe takes its groceries with it, or puts them in the pantry.
			client.invalidateQueries({ queryKey: ['groceries'] }),
			client.invalidateQueries({ queryKey: groceryCountKey }),
			client.invalidateQueries({ queryKey: ['pantry'] }),
		])

	async function write(
		recipeId: string,
		plan: Plan | null,
		send: () => Promise<void>,
	) {
		await client.cancelQueries({ queryKey: planKey(recipeId) })
		client.setQueryData(planKey(recipeId), plan)

		const sent = last.then(send)
		const landed = sent.catch(() => undefined)

		last = landed

		try {
			await sent
		} finally {
			// Read before the last one lands, it would show without it.
			if (last === landed) await refresh()
		}
	}

	// The plan as it stands, for a change made after waiting on something else.
	const current = (recipeId: string) =>
		client.getQueryData<Plan | null>(planKey(recipeId)) ?? null

	const plan = (recipeId: string, skipped: string[], plannedAt?: Date) =>
		write(
			recipeId,
			{ skipped, plannedAt: plannedAt ?? new Date() },
			async () => {
				await planCook({ data: { recipeId, skipped, plannedAt } })
			},
		)

	const drop = (recipeId: string) =>
		write(recipeId, null, async () => {
			await dropPlan({ data: { recipeId } })
		})

	// On the stove, with what was in the cart put in the pantry. Says how much
	// that was.
	async function start(recipeId: string) {
		const sent = last.then(async () => {
			// A tick still on its way counts as in the cart.
			await groceriesSettled()

			return startCook({ data: { recipeId } })
		})

		// In turn, so a recipe removed right after isn't put back.
		last = sent.catch(() => undefined)

		try {
			return await sent
		} finally {
			await refresh()
		}
	}

	async function stop(recipeId: string) {
		try {
			await updateCooking({ data: { recipeId, action: 'pause' } })
		} finally {
			await refresh()
		}
	}

	// Not happening: off what's in progress, and its groceries off the list.
	// Hands back those, for undo.
	async function remove(recipeId: string) {
		let gone: Awaited<ReturnType<typeof dropPlan>> | undefined

		await write(recipeId, null, async () => {
			// Food still on its way to the list lands first, so it goes too.
			await groceriesSettled()
			gone = await dropPlan({ data: { recipeId, groceries: true } })
		})

		return gone?.groceries
	}

	// Back in progress with the groceries it went with.
	const putBack = (recipeId: string, before: Plan, groceries?: LetGo) =>
		write(recipeId, before, async () => {
			await planCook({ data: { recipeId, ...before, groceries } })
		})

	// Back as it was: in progress with its skips and its day, or off it.
	const restore = (recipeId: string, before: Plan | null) =>
		before ? plan(recipeId, before.skipped, before.plannedAt) : drop(recipeId)

	// Cooked: off what's in progress, and the food it used up out of the pantry. Hands back
	// how things stood, for undo.
	async function finish(recipeId: string, usedUp: string[]) {
		let done: Cooked | undefined

		await write(recipeId, null, async () => {
			done = await finishCook({ data: { recipeId, usedUp } })
		})

		return done
	}

	// Not cooked after all: as it was before.
	async function unfinish(recipeId: string, done: Cooked) {
		await write(recipeId, done.plan, () =>
			unfinishCook({ data: { recipeId, ...done } }),
		)
	}

	return {
		current,
		plan,
		start,
		stop,
		drop,
		remove,
		putBack,
		restore,
		finish,
		unfinish,
	}
}

type LetGo = NonNullable<Awaited<ReturnType<typeof dropPlan>>>['groceries']

type Cooked = Awaited<ReturnType<typeof finishCook>>
