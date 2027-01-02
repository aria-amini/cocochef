import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import { getCooking, startCook, updateCooking } from '@/lib/cooking/server'

export const cookingKey = ['cooking'] as const

type Cooking = { active: boolean; checked: string[] }

// What is ticked off one recipe, as kept with the account.
export const cookingQuery = (recipeId: string) => ({
	queryKey: [...cookingKey, recipeId],
	queryFn: async (): Promise<Cooking | null> => {
		const now = await getCooking({ data: { recipeId } })

		return now && { active: now.active, checked: now.checked }
	},
	staleTime: 0,
})

type Queue = {
	last: Promise<unknown>
	waiting: number
	// What shows from the first tap until the last is saved, wherever the recipe
	// is on screen.
	shown: readonly string[] | undefined
	// Whether the server has it on the stove, which only a start that landed
	// makes so.
	started: boolean
	// Whether it only shows as on the stove, with the start still to land. A tick
	// made then starts it itself, as it can get there first, or the start can fail.
	starting: boolean
	watching: Set<() => void>
}

// Each recipe's ticks on their way to the server, one write at a time in the
// order ticked. Kept outside the page, so a recipe left and come back to goes on
// behind the ticks it left with.
const queues = new Map<string, Queue>()

function queueFor(recipeId: string) {
	const queue = queues.get(recipeId) ?? {
		last: Promise.resolve(),
		waiting: 0,
		shown: undefined,
		started: false,
		starting: false,
		watching: new Set(),
	}

	queues.set(recipeId, queue)

	return queue
}

function show(queue: Queue, shown: Queue['shown']) {
	queue.shown = shown
	queue.watching.forEach((redraw) => redraw())
}

// Once every tick so far on a recipe has landed.
export const ticksSettled = (recipeId: string) => queues.get(recipeId)?.last

// Said as a recipe first shows as on the stove, before its start is sent.
export function startShown(recipeId: string, starting: boolean) {
	queueFor(recipeId).starting = starting
}

// The start landed, so a tick waiting behind it has no need to start it again.
export function startLanded(recipeId: string) {
	const queue = queueFor(recipeId)

	queue.starting = false
	queue.started = true
}

// Puts a recipe on the stove or takes it off, after the ticks made before and
// ahead of any made meanwhile, which the server takes only once it's there.
export function startAhead(recipeId: string, send: () => Promise<void>) {
	const queue = queueFor(recipeId)
	const sent = queue.last.then(send)

	queue.last = sent.catch(() => undefined)

	return sent
}

// What the cook has ticked off a recipe: "i2" its third ingredient, "s0" its
// first step. Kept with their account, so it is the same wherever the recipe
// is shown and still there after a look at something else.
export function useTicks(recipeId: string, enabled = true) {
	const client = useQueryClient()
	const key = [...cookingKey, recipeId]

	const watch = useCallback(
		(redraw: () => void) => {
			const { watching } = queueFor(recipeId)
			watching.add(redraw)

			return () => watching.delete(redraw)
		},
		[recipeId],
	)

	const own = useSyncExternalStore(
		watch,
		() => queues.get(recipeId)?.shown,
		() => undefined,
	)

	const { data: stored, isPending } = useQuery({
		...cookingQuery(recipeId),
		enabled,
	})

	const checked = new Set(own ?? stored?.checked)

	function toggle(item: string) {
		const queue = queueFor(recipeId)
		const done = !checked.has(item)
		const next = [...checked].filter((each) => each !== item)

		if (done) next.push(item)

		// The cook pressed start, so it's to be one of the dinners too.
		const { starting } = queue

		if (!queue.waiting) queue.started = !!stored?.active && !starting
		show(queue, next)

		void client.cancelQueries({ queryKey: key })
		client.setQueryData<Cooking>(key, { active: true, checked: next })
		queue.waiting++

		queue.last = queue.last
			.then(async () => {
				if (!queue.started && starting) {
					await startCook({ data: { recipeId } })
					queue.starting = false
					void client.invalidateQueries({ queryKey: ['plans'] })
				} else if (!queue.started)
					await updateCooking({ data: { recipeId, action: 'start' } })
				queue.started = true
				await updateCooking({ data: { recipeId, action: 'check', item, done } })
			})
			.catch(() => toast.error("couldn't save that — try again"))
			.then(async () => {
				queue.waiting--

				// The last one in settles what is shown.
				if (queue.waiting) return
				client.setQueryData<Cooking | null>(
					key,
					(now) => now && { ...now, active: queue.started },
				)
				await client.invalidateQueries({ queryKey: key })

				if (!queue.waiting) show(queue, undefined)
			})
	}

	// Once every tick so far has landed.
	const settled = () => queueFor(recipeId).last

	return {
		checked,
		toggle,
		settled,
		// On the stove: started, and not left for hours.
		cooking: stored?.active ?? false,
		reading: isPending,
	}
}
