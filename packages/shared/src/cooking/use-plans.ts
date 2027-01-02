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
import { groceriesSettled, kitchenChanged } from '../groceries/in-turn'
import {
	cookingKey,
	startAhead,
	startLanded,
	startShown,
	ticksSettled,
} from './use-ticks'

export type Plan = {
	skipped: string[]
	plannedAt: Date
}

// Also read again when groceries are ticked: food bought for a recipe puts it in
// progress.
export const plansKey = ['plans'] as const

export const planKey = (recipeId: string) => [...plansKey, 'recipe', recipeId]

export const planQuery = (recipeId: string) => ({
	queryKey: planKey(recipeId),
	// Read before a change lands, it would show without it, and the next
	// change would be made on top of that.
	queryFn: async () => {
		await last

		return getPlan({ data: { recipeId } })
	},
})

// Whether a recipe is in progress, and what's skipped for it while it is.
export function usePlan(recipeId: string, enabled: boolean) {
	return useQuery({ ...planQuery(recipeId), enabled, staleTime: 0 })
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

// Once every change so far has landed.
export const plansSettled = () => last

// Putting a recipe in progress and taking it off. The recipe's own plan changes
// at once, so its pill counts right while the write lands; home's list
// catches up after.
export function usePlanWrites() {
	const client = useQueryClient()

	const refresh = () => {
		kitchenChanged()

		return Promise.all([
			client.invalidateQueries({ queryKey: plansKey }),
			client.invalidateQueries({ queryKey: cookingKey }),
			// A recipe takes its groceries with it, or puts them in the pantry.
			client.invalidateQueries({ queryKey: ['groceries'] }),
			client.invalidateQueries({ queryKey: groceryCountKey }),
			client.invalidateQueries({ queryKey: ['pantry'] }),
		])
	}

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

	const plan = (recipeId: string, skipped: string[], plannedAt?: Date) => {
		return write(
			recipeId,
			{ skipped, plannedAt: plannedAt ?? new Date() },
			async () => {
				await planCook({ data: { recipeId, skipped, plannedAt } })
			},
		)
	}

	// On the stove or off it, and in progress either way, with what was skipped
	// for it still skipped.
	async function stove(
		recipeId: string,
		active: boolean,
		send: () => Promise<void>,
	) {
		const key = [...cookingKey, recipeId]

		await client.cancelQueries({ queryKey: key })
		startShown(recipeId, active)
		client.setQueryData<{ active: boolean; checked: string[] } | null>(
			key,
			(now) => ({ checked: [], ...now, active }),
		)

		await write(
			recipeId,
			client.getQueryData<Plan | null>(planKey(recipeId)) ?? {
				skipped: [],
				plannedAt: new Date(),
			},
			() => startAhead(recipeId, send),
		)
	}

	const start = (recipeId: string) =>
		stove(recipeId, true, async () => {
			await startCook({ data: { recipeId } })
			startLanded(recipeId)
		})

	// Off the stove for now: still one of the dinners, with its groceries and
	// what was ticked.
	const pause = (recipeId: string) =>
		stove(recipeId, false, async () => {
			await updateCooking({ data: { recipeId, action: 'pause' } })
		})

	const drop = (recipeId: string) =>
		write(recipeId, null, async () => {
			// A step ticked just before lands first, so it's cleared too.
			await ticksSettled(recipeId)
			await dropPlan({ data: { recipeId } })
		})

	// Not happening: off what's in progress, and its groceries off the list.
	// Hands back those, for undo.
	async function remove(recipeId: string) {
		let gone: Awaited<ReturnType<typeof dropPlan>> | undefined

		await write(recipeId, null, async () => {
			// Food still on its way to the list, and steps being ticked, land first,
			// so they go too.
			await Promise.all([groceriesSettled(), ticksSettled(recipeId)])
			gone = await dropPlan({ data: { recipeId, groceries: true } })
		})

		return gone?.groceries
	}

	// Back in progress with the groceries it went with.
	const putBack = (recipeId: string, before: Plan, groceries?: LetGo) =>
		write(recipeId, before, async () => {
			await planCook({ data: { recipeId, ...before, groceries } })
		})

	// Back as it was: in progress with its skips and its day, or off it. On the
	// stove since, it stays: taking back what came before doesn't end a cook.
	async function restore(recipeId: string, before: Plan | null) {
		if (before) {
			await plan(recipeId, before.skipped, before.plannedAt)

			return
		}

		const cooking = client.getQueryData<{ active: boolean } | null>([
			...cookingKey,
			recipeId,
		])

		if (!cooking?.active) await drop(recipeId)
	}

	// Cooked: off what's in progress, and the food it used up out of the pantry,
	// or out of the cart when it never got there. Hands back how things stood,
	// for undo.
	async function finish(
		recipeId: string,
		usedUp: string[],
		fromCart: string[],
	) {
		let done: Cooked | undefined

		await write(recipeId, null, async () => {
			done = await finishCook({ data: { recipeId, usedUp, fromCart } })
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
		plan,
		start,
		pause,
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
