import { authClient } from '@/lib/auth/client'

import { usePlan } from '../cooking/use-plans'
import {
	addWeights,
	buyingAmount,
	buyingForAll,
	isContainer,
	stepShopping,
} from '../groceries/amounts'
import { groceryLine } from '../groceries/list'
import { sameItem } from '../groceries/model'
import { freshHerb, saysDried } from '../groceries/packs'
import {
	findForRecipe,
	findInPantry,
	foodOf,
	isBasic,
	keptOnHand,
	standInsFor,
} from '../pantry/foods'
import { asksFor, foodGroups, foodKey } from '../pantry/readiness'
import { lineStatus } from '../pantry/status'
import { useGroceryLines, usePantry } from '../pantry/use-pantry'
import { ingredientCategory } from './ingredient-groups'
import { amountOf, ingredientSubject, withAmount } from './ingredient-line'

// What the kitchen and the list say of a recipe's food: each food, and
// whether it's home, on the list for this recipe, or on it for another.
// Signed out, nothing is known, and the recipe can only offer to shop once
// the cook has an account.
export function useRecipeShop(
	recipeId: string,
	lines: string[],
	enabled = true,
	// What's skipped for it, when that's been read already.
	skipped?: readonly string[],
) {
	const session = authClient.useSession()
	const signedIn = !!session.data?.user
	const signedOut = !session.isPending && !signedIn
	const pantry = usePantry(signedIn && enabled)
	const list = useGroceryLines(signedIn && enabled)

	const plan = usePlan(recipeId, signedIn && enabled && !skipped)

	const known = signedIn && pantry.isSuccess && list.isSuccess

	// Still finding out what's home. A read that failed is done, with nothing
	// known.
	const reading =
		enabled &&
		(session.isPending || (signedIn && (pantry.isPending || list.isPending)))

	const kept = pantry.data ?? []

	const { rows, waiting, missing } = shopFor(
		recipeId,
		lines,
		kept,
		list.data ?? [],
		skipped ?? plan.data?.skipped,
	)

	// Whether the pantry knows anything yet: until it does, a recipe can't
	// say what's missing, only offer to shop for it.
	const stocked = kept.length > 0

	return {
		signedIn,
		signedOut,
		known,
		reading,
		rows,
		stocked,
		waiting,
		missing,
	}
}

export type RecipeShop = ReturnType<typeof useRecipeShop>

type Kept = NonNullable<ReturnType<typeof usePantry>['data']>

type Listed = NonNullable<ReturnType<typeof useGroceryLines>['data']>

// The list's line for a recipe's food. Told by the whole line, since its name
// alone leaves out that tomatoes come in a can. `adds` is what adding the food
// puts there, whose shorter words can read as another food than the recipe's.
function lineFor<Line extends { text: string; name: string }>(
	line: string,
	adds: string,
	among: readonly Line[],
) {
	const keyOf = (text: string) => foodOf(text) && foodKey(text)
	const food = keyOf(line)
	const name = sameItem(ingredientSubject(groceryLine(adds)))
	const said = among.map((item) => ({ item, food: keyOf(item.text) }))

	return (
		said.find((each) => food && each.food === food) ??
		said.find(
			(each) =>
				name && sameItem(each.item.name) === name && each.food === keyOf(adds),
		) ??
		// "thyme" typed with no more said is any thyme.
		said.find(
			(each) =>
				freshHerb(line) &&
				!amountOf(each.item.text) &&
				!saysDried(each.item.text) &&
				each.food === food?.replace(/^fresh /, ''),
		) ??
		said.find(
			(each) =>
				(!food || !each.food) && findInPantry(line, [each.item]) !== undefined,
		)
	)?.item
}

// Which lines of a row are skipped. Skipping a row skips every line folded into
// it. A line skipped on its own, before it was folded, is skipped alone.
const skippedOf = (group: readonly string[], skipped: readonly string[]) =>
	group[0] !== undefined && skipped.includes(group[0])
		? group
		: group.filter((each) => skipped.includes(each))

// The same, from a pantry and a list already read.
export function shopFor(
	recipeId: string,
	lines: string[],
	kept: Kept,
	list: Listed,
	skipped: readonly string[] = [],
) {
	const named = list.map((item) => ({
		...item,
		name: ingredientSubject(groceryLine(item.text)),
	}))

	const items = named.filter((item) => !item.inCart)
	const waitingTexts = items.map((item) => item.text)
	const inCart = named.filter((item) => item.inCart)

	// In the cart for this recipe is as good as on the list: bought, just not
	// put away yet.
	const carted = named.filter(
		(item) =>
			item.inCart && item.recipes.some((recipe) => recipe.id === recipeId),
	)

	const mine = items.filter((item) =>
		item.recipes.some((recipe) => recipe.id === recipeId),
	)

	const rows = foodGroups(lines).flatMap((group) => {
		const [line = ''] = group
		const without = skippedOf(group, skipped)

		// A row skipped whole still says what it would take.
		const asks =
			without.length === group.length
				? group
				: group.filter((each) => !without.includes(each))

		const status = lineStatus(line, kept, waitingTexts)

		if (!status) return []

		const bought = buyingAmount(line)

		const adds = `${buyingForAll(asks) ?? bought.amount} ${bought.name}`

		// On the list for this recipe, it's in this recipe's cart. On it for
		// another (or typed in by hand), it's still to get here: another
		// recipe's can of tomatoes isn't this one's.
		const onList = lineFor(line, adds, mine) ?? lineFor(line, adds, carted)
		const elsewhere = onList ? undefined : lineFor(line, adds, items)
		const have = findForRecipe(line, kept)

		// Salt and the like are home until the cook says they're out.
		// A fresh herb isn't kept as its dried jar is.
		const basic = !freshHerb(line) && isBasic(line, ingredientCategory(line))

		const home = basic
			? have?.level !== 'out'
			: have !== undefined && have.level !== 'out' && !have.stale

		return [
			{
				line,
				status,
				name: bought.name,
				// What adding it puts on the list: the food as a shop sells it,
				// in the amount the recipe needs ("2 lb ground beef", "1 jar
				// cumin").
				adds,
				// This line and the ones folded into it: cloves for the sauce and the rub.
				asks,
				onList,
				elsewhere,
				home,
				// Typed in by hand or for another recipe, and in the cart already: got,
				// if not put away yet.
				carted: home || onList ? undefined : lineFor(line, adds, inCart),
				// Home only because most kitchens have it: the pantry doesn't say.
				assumed: home && !have,
				// The pantry's item for it, home or not, so the cook can say
				// it isn't after all.
				item: have,
				// What else is home that does for it, as basmati does for rice.
				standIns: standInsFor(line, kept).filter((item) => item !== have),
				// Kept on hand, as salt is: one not bought is most likely home.
				staple: have?.staple ?? keptOnHand(line, ingredientCategory(line)),
			},
		]
	})

	// What the list still has to buy for it, however its lines were put since.
	const waiting = mine.length

	// Needed, and neither home, in the cart, nor on the list for it.
	const missing = rows.filter((row) => !row.home && !row.onList && !row.carted)

	return { rows, waiting, missing }
}

// A list line with its amount said: one typed with none ("flour") is what a
// shop sells one of ("1 bag flour"), so its stepper has a number to step.
export function withAmountSaid(text: string) {
	if (amountOf(text)) return text

	// Only the amount goes in front: "chicken thighs, boneless" keeps how
	// the cook put it.
	return `${buyingAmount(text).amount} ${text}`
}

// How much a list line says to buy, as its stepper shows it: "2 lb", "3
// bags", "4".
export function amountShown(text: string) {
	const amount = amountOf(withAmountSaid(text))

	return amount ? withAmount(amount.quantity, amount.unit, '') : '1'
}

// What the recipes a list line is for ask of it, as they put it and without what's
// skipped for them, or nothing when one of them can't be read.
export function wantedBy(
	line: string,
	recipes: readonly { id: string }[],
	plans: readonly {
		recipeId: string
		ingredients: string[]
		skipped: string[]
	}[],
) {
	const wanted: string[] = []

	for (const { id } of recipes) {
		const plan = plans.find((each) => each.recipeId === id)

		if (!plan) return undefined

		const skipped = new Set(
			foodGroups(plan.ingredients).flatMap((group) =>
				skippedOf(group, plan.skipped),
			),
		)

		wanted.push(
			...asksFor(line, plan.ingredients).filter((each) => !skipped.has(each)),
		)
	}

	return wanted
}

// Two amounts of one food as one line: added up when they're in the same
// unit ("1 can" and "1 can" is "2 cans") or both in containers, else the first a
// step bigger.
export function together(onList: string, more: string) {
	const a = amountOf(withAmountSaid(onList))
	const b = amountOf(withAmountSaid(more))

	if (
		a &&
		b &&
		(a.unit === b.unit || (isContainer(a.unit) && isContainer(b.unit)))
	)
		return withAmount(a.quantity + b.quantity, a.unit, a.rest)

	const weight = a && b && addWeights([a, b])

	if (weight) return withAmount(weight.quantity, weight.unit, a.rest)

	return stepShopping(withAmountSaid(onList), 1)
}
