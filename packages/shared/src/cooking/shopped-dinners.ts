import { useState } from 'react'

import type { useGroceryList } from '../groceries/use-grocery-list'
import { toLines, usePantry } from '../pantry/use-pantry'
import { shopFor } from '../recipes/use-recipe-shop'
import type { Planned } from './use-in-progress-row'

// The dinners this shop was for that have all their food once the cart is put
// away, to offer cooking. One whose food was home all along isn't news.
export function shoppedDinners(
	plans: readonly Pick<
		Planned,
		'recipeId' | 'ingredients' | 'skipped' | 'cooking'
	>[],
	lines: Parameters<typeof shopFor>[3],
	pantry: Parameters<typeof shopFor>[2],
) {
	return plans.flatMap((plan) => {
		const bought = lines.some(
			(line) =>
				line.inCart && line.recipes.some(({ id }) => id === plan.recipeId),
		)

		if (!bought || plan.cooking) return []

		const shop = shopFor(
			plan.recipeId,
			plan.ingredients,
			pantry,
			lines,
			plan.skipped,
		)

		const ready =
			!shop.waiting &&
			shop.missing.every((row) => plan.skipped.includes(row.line))

		return ready ? [plan.recipeId] : []
	})
}

// The end of a shop: what's ticked goes home, and the dinners it was for that now
// have all their food are offered to cook.
export function useShopDone(
	plans: readonly Planned[],
	{
		items,
		inCart,
		clearTicked,
	}: Pick<
		ReturnType<typeof useGroceryList>,
		'items' | 'inCart' | 'clearTicked'
	>,
) {
	const pantry = usePantry(true).data
	const [shopped, setShopped] = useState<string[]>([])
	const [ending, setEnding] = useState(false)

	// Whether that's all: nothing left to buy, and no dinner to offer.
	async function finish() {
		const left = items.length - inCart.length
		const ready = pantry ? shoppedDinners(plans, toLines(items), pantry) : []

		setEnding(true)
		const cleared = await clearTicked()

		if (cleared) setShopped(ready)
		setEnding(false)

		return !!cleared && !left && !ready.length
	}

	return {
		finish,
		ending,
		// Put back on the list by undo, or started or dropped since, one goes.
		ready: plans.filter(
			(plan) =>
				shopped.includes(plan.recipeId) &&
				!plan.cooking &&
				!items.some((item) =>
					item.recipes.some((recipe) => recipe.id === plan.recipeId),
				),
		),
	}
}
