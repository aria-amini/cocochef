import { useEffect, useEffectEvent, useState } from 'react'
import { toast } from 'sonner'

import { foodOf, spoilsSoon } from '../pantry/foods'
import { ingredientCategory } from '../recipes/ingredient-groups'
import type { RecipeShop } from '../recipes/use-recipe-shop'
import { undoToast } from '../utils/undo-toast'
import { boughtMore, leavesSome } from './leftovers'
import { usePlan, usePlanWrites } from './use-plans'

export type FreshFood = {
	id: string
	name: string
	line: string
	// Where it is: the pantry, the cart, or some of it in each.
	pantryId?: string | undefined
	cartId?: string | undefined
	// Likely only some of it went in, as with parsley for a garnish.
	some: boolean
}

// The end of a cook, wherever it's said: the recipe comes off what's in
// progress, and the fresh food it was bought for is asked about, since
// only the cook knows if any is left.
export function useCookDone(recipeId: string, shop: RecipeShop) {
	const [asking, setAsking] = useState(false)
	const plans = usePlanWrites()
	const plan = usePlan(recipeId, shop.signedIn)

	// What was left out wasn't used up.
	const used = shop.rows.filter((row) => !plan.data?.skipped.includes(row.line))

	// Fresh food home that a meal is bought for, once each: what cooking
	// most likely used up. What a kitchen keeps on hand isn't asked about.
	const foods = new Map<string, FreshFood>()

	for (const { home, item, line, name, onList, staple } of used) {
		const kept =
			home && item?.spoils && !item.staple && item.level !== 'out'
				? item
				: undefined

		// Bought and not put away. For another recipe too, it's still wanted.
		const cart =
			onList?.inCart &&
			onList.recipes.length === 1 &&
			!staple &&
			spoilsSoon(name, ingredientCategory(line))
				? onList
				: undefined

		const id = kept?.id ?? cart?.id

		// Four avocados at home, for its one.
		const spare =
			!!kept?.quantity &&
			boughtMore(
				`${kept.quantity} ${kept.name}`,
				used.flatMap((row) =>
					row.item?.id === kept.id && !leavesSome(row.line) ? [row.adds] : [],
				),
			)

		if (id)
			foods.set(id, {
				id,
				name: kept?.name ?? foodOf(line)?.name ?? name,
				line,
				pantryId: kept?.id,
				cartId: cart?.id,
				// Asked for twice, one line that takes all of it is enough.
				some: spare || (leavesSome(line) && (foods.get(id)?.some ?? true)),
			})
	}

	const fresh = [...foods.values()]

	// Whether it was saved.
	async function finish(usedUp: readonly FreshFood[]) {
		setAsking(false)

		try {
			const done = await plans.finish(
				recipeId,
				usedUp.flatMap((food) => food.pantryId ?? []),
				usedUp.flatMap((food) => food.cartId ?? []),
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
				)

			return true
		} catch {
			toast.error("couldn't save that — try again")

			return false
		}
	}

	// Done, with nothing asked: what the amounts say it used up goes, from the
	// pantry and from the cart. The rest of a bottle or a bunch stays in the cart,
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
				fresh.flatMap((food) => (food.some ? [] : (food.pantryId ?? []))),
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
		cooked,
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
