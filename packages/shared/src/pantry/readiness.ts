import { buyingAmount, buyingForAll } from '../groceries/amounts'
import { groceryLine, shoppingLine } from '../groceries/list'
import { sameItem } from '../groceries/model'
import { freshHerb, saysDried } from '../groceries/packs'
import {
	amountOf,
	ingredientHeading,
	ingredientSubject,
} from '../recipes/ingredient-line'
import { categoryKey } from './catalog'
import { findForRecipe, findInPantry, foodOf } from './foods'
import { type KeptFood, lineStatus } from './status'

export type Readiness = { home: number; listed: number; total: number }

const isFood = (line: string) =>
	!!line.trim() && ingredientHeading(line) === undefined

// Every line of the recipe that asks for the food `line` does, repeats and all,
// for adding up how much it takes.
export const asksFor = (line: string, lines: readonly string[]) =>
	lines.filter((each) => isFood(each) && foodKey(each) === foodKey(line))

// The recipe's lines, without its section names, those bought as one together:
// 2 sprigs of thyme for the sauce and 4 for the main are one thyme, and an onion
// in each is 2 onions. Kinds the cook picks between (a red pepper and a green)
// stay apart, as do amounts that don't add up (an onion, and a pound of them).
export function foodGroups(lines: readonly string[]) {
	const byFood = new Map<string, string[]>()

	for (const line of lines) {
		if (!isFood(line)) continue

		const food = foodKey(line)
		const same = byFood.get(food)

		if (same) same.push(line)
		else byFood.set(food, [line])
	}

	return [...byFood.values()]
		.flatMap((same) => (same.length > 1 ? boughtTogether(same) : [same]))
		.sort(([a = ''], [b = '']) => lines.indexOf(a) - lines.indexOf(b))
}

// Lines for one food, those that can be one on the list together.
function boughtTogether(lines: readonly string[]) {
	const groups: { bought: string; kind: string; asks: string[] }[] = []

	for (const line of lines) {
		const bought = sameItem(shoppingLine(line))

		// However its sprigs are put, a fresh herb is one kind.
		const kind = freshHerb(line) ? '' : categoryKey(buyingAmount(line).name)

		const group =
			groups.find((each) => each.kind === kind && each.bought === bought) ??
			groups.find(
				(each) =>
					each.kind === kind &&
					buyingForAll([...each.asks, line]) !== undefined,
			)

		if (group) group.asks.push(line)
		else groups.push({ bought, kind, asks: [line] })
	}

	return groups.map((group) => group.asks)
}

// The recipe's food, each once, by the first line that asks for it.
export const foodsOf = (lines: readonly string[]) =>
	foodGroups(lines).flatMap(([line]) => (line === undefined ? [] : [line]))

// The food a line is for, to count it once: "1 onion" and "2 onions" are
// both onions. A fresh herb isn't its dried jar, said to be fresh or not: "4
// sprigs thyme" is fresh thyme.
export function foodKey(line: string) {
	const key = foodOf(line)?.key

	if (key && freshHerb(line)) return `fresh ${key.replace(/^fresh /, '')}`

	return key ?? sameItem(ingredientSubject(groceryLine(line)))
}

// Tells whether one of the list's lines is the food a recipe's line asks for.
export function listedIn(listed: readonly { text: string }[]) {
	const foods = new Set(listed.map((item) => foodKey(item.text)))

	const named = listed.map((item) => ({
		fresh: freshHerb(item.text),
		// "thyme" typed with no more said is any thyme.
		any: !amountOf(item.text) && !saysDried(item.text),
		name: ingredientSubject(groceryLine(item.text)),
	}))

	return (line: string) => {
		if (!named.length) return false

		if (foods.has(foodKey(line))) return true

		// A jar of thyme isn't the sprigs, nor the sprigs the jar.
		const fresh = freshHerb(line)

		const among = named.filter(
			(item) => item.fresh === fresh || (fresh && item.any),
		)

		return findInPantry(line, among) !== undefined
	}
}

// How ready a recipe is to cook, counted as its own page counts it: of the
// foods it needs, how many are home, and how many more are on the list for
// it (in the cart counts: bought, not put away yet). A food the cook skipped
// for it isn't needed. Undefined when it needs nothing that's ever bought.
export function readinessOf(
	lines: readonly string[],
	kept: readonly KeptFood[],
	// The grocery lines kept for this recipe, waiting or in the cart.
	listed: readonly { text: string }[],
	// What the cook is doing without, while it's in progress.
	skipped: readonly string[] = [],
): Readiness | undefined {
	const isListed = listedIn(listed)
	const counted = new Set<string>()
	let home = 0
	let onIt = 0
	let total = 0

	for (const line of foodsOf(lines)) {
		// Water and the like are never bought, so never missing.
		if (!lineStatus(line, kept, [])) continue

		const food = foodKey(line)

		if (counted.has(food)) continue

		const have = findForRecipe(line, kept)

		if (isListed(line)) onIt++
		else if (have && have.level !== 'out' && !have.stale) home++
		// Skipped here, another line may still ask for it.
		else if (skipped.includes(line)) continue

		counted.add(food)
		total++
	}

	return total ? { home, listed: onIt, total } : undefined
}
