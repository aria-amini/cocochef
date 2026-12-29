import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { getCooking, updateCooking } from '@/lib/cooking/server'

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

// Each recipe's ticks on their way to the server, one write at a time in the
// order ticked. Kept outside the page, so a recipe left and come back to goes on
// behind the ticks it left with.
const queues = new Map<string, { last: Promise<unknown>; waiting: number }>()

function queueFor(recipeId: string) {
	const queue = queues.get(recipeId) ?? { last: Promise.resolve(), waiting: 0 }
	queues.set(recipeId, queue)

	return queue
}

// What the cook has ticked off a recipe: "i2" its third ingredient, "s0" its
// first step. Kept with their account, so it is the same wherever the recipe
// is shown and still there after a look at something else.
export function useTicks(recipeId: string) {
	const client = useQueryClient()
	const key = [...cookingKey, recipeId]

	// Ticked here: what shows from the tap until it is saved.
	const [own, setOwn] = useState<readonly string[]>()

	const { data: stored } = useQuery(cookingQuery(recipeId))

	const checked = new Set(own ?? stored?.checked)

	function toggle(item: string) {
		const queue = queueFor(recipeId)
		const done = !checked.has(item)
		const next = [...checked].filter((each) => each !== item)

		if (done) next.push(item)
		setOwn(next)

		const starts = !stored?.active

		void client.cancelQueries({ queryKey: key })
		client.setQueryData<Cooking>(key, { active: true, checked: next })
		queue.waiting++

		queue.last = queue.last
			.then(async () => {
				if (starts) await updateCooking({ data: { recipeId, action: 'start' } })
				await updateCooking({ data: { recipeId, action: 'check', item, done } })
			})
			.catch(() => toast.error("couldn't save that — try again"))
			.then(async () => {
				queue.waiting--

				// The last one in settles what is shown.
				if (queue.waiting) return
				await client.invalidateQueries({ queryKey: key })

				if (!queue.waiting) setOwn(undefined)
			})
	}

	// Once every tick so far has landed.
	const settled = () => queueFor(recipeId).last

	return { checked, toggle, settled }
}
