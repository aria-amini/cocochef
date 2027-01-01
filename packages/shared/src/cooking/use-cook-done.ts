import { toast } from 'sonner'

import { foodOf } from '../pantry/foods'
import type { RecipeShop } from '../recipes/use-recipe-shop'
import { undoToast } from '../utils/undo-toast'
import { boughtMore, leavesSome } from './leftovers'
import { usePlan, usePlanWrites } from './use-plans'

// The end of a cook, wherever it's said: the recipe comes off what's in progress,
// and the fresh food the amounts say it used up goes with it.
export function useCookDone(recipeId: string, shop: RecipeShop) {
	const plans = usePlanWrites()
	const plan = usePlan(recipeId, shop.signedIn)

	// What was left out wasn't used up.
	const used = shop.rows.filter((row) => !plan.data?.skipped.includes(row.line))

	// Fresh food home that a meal is bought for, and whether some of it is likely
	// left, as with parsley for a garnish. What a kitchen keeps on hand stays.
	const fresh = new Map<string, { some: boolean }>()

	for (const { home, item, line } of used) {
		if (!home || !item?.spoils || item.staple || item.level === 'out') continue

		// Four avocados at home, for its one.
		const spare =
			!!item.quantity &&
			boughtMore(
				`${item.quantity} ${item.name}`,
				used.flatMap((row) =>
					row.item?.id === item.id && !leavesSome(row.line) ? [row.adds] : [],
				),
			)

		// Asked for twice, one line that takes all of it is enough.
		const some =
			spare || (leavesSome(line) && (fresh.get(item.id)?.some ?? true))

		fresh.set(item.id, { some })
	}

	// What it used up goes, from the pantry and from the cart. The rest of a bottle or a bunch stays in the cart,
	// for clearing it to put away. Whether it was saved.
	async function cooked() {
		// A spoonful takes none of another bunch: what it's bought as isn't what it
		// uses.
		const neededOf = (id: string) =>
			used.flatMap((row) =>
				row.onList?.id === id && !leavesSome(row.line) ? [row.adds] : [],
			)

		try {
			const done = await plans.finish(
				recipeId,
				[...fresh].flatMap(([id, { some }]) => (some ? [] : [id])),
				used.flatMap(({ line, onList }) =>
					onList?.inCart &&
					onList.recipes.length === 1 &&
					// A food the catalog doesn't know goes by its amount alone.
					!foodOf(line)?.staple &&
					!leavesSome(line) &&
					!boughtMore(onList.text, neededOf(onList.id))
						? [onList.id]
						: [],
				),
			)

			if (done)
				undoToast(
					'cooked',
					() =>
						void plans.unfinish(recipeId, done).catch(() => {
							toast.error("couldn't undo that — try again")
						}),
				)

			return true
		} catch {
			toast.error("couldn't save that — try again")

			return false
		}
	}

	// Until the plan is read, what was left out would count as used up.
	return { cooked, reading: shop.signedIn && plan.isPending }
}
