import { toast } from 'sonner'

import type { RecipeShop } from '../recipes/use-recipe-shop'
import { undoToast } from '../utils/undo-toast'
import { usePlan, usePlanWrites } from './use-plans'

// Picking a recipe to make, whether tonight or next week: it goes with home's
// dinners, and its page moves on to what's to buy for it.
export function useMake(recipeId: string, shop: RecipeShop) {
	const plan = usePlan(recipeId, shop.signedIn)
	const plans = usePlanWrites()

	async function make() {
		try {
			await plans.plan(recipeId, [])
			undoToast(
				'added to your dinners',
				() =>
					void plans
						.restore(recipeId, null)
						.catch(() => toast.error("couldn't undo that — try again")),
			)
		} catch {
			toast.error("couldn't save that — try again")
		}
	}

	return {
		// Food already on the list for it says so too.
		making: !!plan.data || shop.waiting > 0,
		known: shop.known && plan.isSuccess,
		make,
	}
}
