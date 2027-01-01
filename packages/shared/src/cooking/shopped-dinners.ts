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

		const shop = shopFor(plan.recipeId, plan.ingredients, pantry, lines)

		const ready =
			!shop.waiting &&
			shop.missing.every((row) => plan.skipped.includes(row.line))

		return ready ? [plan.recipeId] : []
	})
}
