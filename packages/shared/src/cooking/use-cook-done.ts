import { toast } from 'sonner'

import { buyingAmount, buyingForAll } from '../groceries/amounts'
import { foodOf } from '../pantry/foods'
import type { RecipeShop } from '../recipes/use-recipe-shop'
import { undoToast } from '../utils/undo-toast'
import { boughtMore, leavesSome } from './leftovers'
import { usePlan, usePlanWrites } from './use-plans'

// What the lines folded into a row take whole. A spoonful takes none of another
// bunch: what it's bought as isn't what it uses.
function takenWhole({ asks, name }: RecipeShop['rows'][number]) {
	const whole = asks.filter((line) => !leavesSome(line))
	const [first] = whole

	return first === undefined
		? []
		: [`${buyingForAll(whole) ?? buyingAmount(first).amount} ${name}`]
}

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

	for (const row of used) {
		const { home, item } = row

		if (!home || !item?.spoils || item.staple || item.level === 'out') continue

		// Four avocados at home, for its one.
		const spare =
			!!item.quantity &&
			boughtMore(
				`${item.quantity} ${item.name}`,
				used.flatMap((each) =>
					each.item?.id === item.id ? takenWhole(each) : [],
				),
			)

		// Asked for twice, one line that takes all of it is enough.
		const some =
			spare || (!takenWhole(row).length && (fresh.get(item.id)?.some ?? true))

		fresh.set(item.id, { some })
	}

	// What it used up goes, from the pantry and from the cart. The rest of a bottle or a bunch stays in the cart,
	// for clearing it to put away. Whether it was saved.
	async function cooked() {
		const neededOf = (id: string) =>
			used.flatMap((row) => (row.onList?.id === id ? takenWhole(row) : []))

		try {
			const done = await plans.finish(
				recipeId,
				[...fresh].flatMap(([id, { some }]) => (some ? [] : [id])),
				used.flatMap((row) => {
					const { line, onList } = row

					return onList?.inCart &&
						onList.recipes.length === 1 &&
						// A food the catalog doesn't know goes by its amount alone.
						!foodOf(line)?.staple &&
						takenWhole(row).length &&
						!boughtMore(onList.text, neededOf(onList.id))
						? [onList.id]
						: []
				}),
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
