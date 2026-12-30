import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'

import { useReadiness } from '../recipes/use-readiness'
import type { RecipeShop } from '../recipes/use-recipe-shop'
import { stageFrom } from './stage'
import { usePlanWrites } from './use-plans'
import { cookingQuery } from './use-ticks'

// Where one recipe is, and the two ways on from there: its food onto the list,
// or the recipe onto the stove.
export function useStage(recipeId: string, shop: RecipeShop) {
	const readiness = useReadiness(recipeId, shop)
	const plans = usePlanWrites()

	const cooking = useQuery({
		...cookingQuery(recipeId),
		enabled: shop.signedIn,
	})

	// Whether it got there.
	async function start() {
		try {
			const { putAway } = await plans.start(recipeId)

			if (putAway)
				toast(
					`put ${putAway} ${putAway === 1 ? 'thing' : 'things'} in your pantry`,
				)

			return true
		} catch {
			toast.error("couldn't start that — try again")

			return false
		}
	}

	return {
		// Nothing until all of it is read.
		stage:
			readiness.known && !cooking.isPending
				? stageFrom(
						[...readiness.missing, ...readiness.waiting],
						!!cooking.data?.active,
					)
				: undefined,
		addMissing: readiness.addMissing,
		start,
	}
}
