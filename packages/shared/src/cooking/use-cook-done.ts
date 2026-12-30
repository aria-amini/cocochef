import { useEffect, useEffectEvent, useState } from 'react'
import { toast } from 'sonner'

import type { RecipeShop } from '../recipes/use-recipe-shop'
import { undoToast } from '../utils/undo-toast'
import { usePlan, usePlanWrites } from './use-plans'

export type FreshFood = {
	id: string
	name: string
	line: string
}

// The end of a cook, wherever it's said: the recipe comes off what's in
// progress, and the fresh food it was bought for is asked about, since
// only the cook knows if any is left.
export function useCookDone(recipeId: string, shop: RecipeShop) {
	const [asking, setAsking] = useState(false)
	const plans = usePlanWrites()

	// Fresh food home that a meal is bought for, once each: what cooking
	// most likely used up. What a kitchen keeps on hand isn't asked about.
	const fresh = [
		...new Map(
			shop.rows.flatMap((row) =>
				row.home && row.item?.spoils && !row.item.staple
					? [
							[
								row.item.id,
								{ id: row.item.id, name: row.item.name, line: row.line },
							] as const,
						]
					: [],
			),
		).values(),
	]

	// Whether it was saved.
	async function finish(usedUp: readonly FreshFood[]) {
		setAsking(false)

		try {
			const done = await plans.finish(
				recipeId,
				usedUp.map((food) => food.id),
			)

			const message = usedUp.length
				? `cooked · ${usedUp.length === 1 ? usedUp[0]?.name : `${usedUp.length} foods`} used up`
				: 'cooked'

			if (done)
				undoToast(
					message,
					() =>
						void plans.unfinish(recipeId, done).catch(() => {
							toast.error("couldn't undo that — try again")
						}),
					'recipe-cook',
				)

			return true
		} catch {
			toast.error("couldn't save that — try again")

			return false
		}
	}

	// With nothing fresh to ask about, it's just done.
	function start() {
		if (fresh.length) setAsking(true)
		else void finish([])
	}

	return {
		fresh,
		start,
		asking,
		stopAsking: () => setAsking(false),
		finish,
	}
}

// The recipe page's end of a cook: whether it's in progress, and asking
// whether it's done once every step is ticked.
export function useDoneCooking(
	recipeId: string,
	shop: RecipeShop,
	stepsDone: boolean,
) {
	const plan = usePlan(recipeId, shop.signedIn)
	const done = useCookDone(recipeId, shop)
	const inProgress = !!plan.data

	// Every step ticked is the cook done, most likely: asked, not assumed.
	const askCooked = useEffectEvent(() => {
		if (!inProgress && !done.fresh.length) return

		toast('cooked it?', {
			id: 'cooked-it',
			position: 'bottom-center',
			duration: 10_000,
			action: { label: 'yes', onClick: done.start },
			cancel: { label: 'not yet', onClick: () => undefined },
		})
	})

	useEffect(() => {
		if (stepsDone) askCooked()
	}, [stepsDone])

	return { ...done, inProgress }
}
