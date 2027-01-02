import { leavesSome } from '../cooking/leftovers'
import { catalogName, foodOf } from '../pantry/foods'
import type { PantryCategory } from '../pantry/model'
import { ingredientCategory } from '../recipes/ingredient-groups'
import {
	amountOf,
	ingredientSubject,
	withAmount,
} from '../recipes/ingredient-line'
import { shoppingLine } from './list'
import { freshHerb, shareOf } from './packs'

// Amounts as a shop sells them, not as a recipe measures them: nobody buys
// a tablespoon of butter or three quarters of a lime.

// A whole thing with no unit: "3 limes". Offered as a unit so a count is
// one tap away from a weight.
export const each = 'each'

// The units each aisle sells in, most usual first.
const unitsByAisle: Record<PantryCategory, readonly string[]> = {
	vegetables: [each, 'lb', 'bunch'],
	fruit: [each, 'lb', 'bag'],
	meat: ['lb', 'g', 'pack'],
	dairy: [each, 'pack'],
	grains: ['bag', 'box', 'lb'],
	cans: ['can', 'jar'],
	sauces: ['bottle', 'jar'],
	spices: ['jar'],
	frozen: ['bag', 'box'],
	other: [each, 'pack'],
}

// Foods a shop sells their own way.
const unitsByFood = new Map<string, readonly string[]>([
	['eggs', ['dozen', each]],
	['milk', ['carton', 'gallon']],
	['oat milk', ['carton']],
	['almond milk', ['carton']],
	['heavy cream', ['carton']],
	['half and half', ['carton']],
	['butter', ['pack', 'lb']],
	['cheddar', ['pack', 'lb']],
	['mozzarella', ['pack', 'lb']],
	['parmesan', ['pack', 'lb']],
	['yogurt', [each, 'pack']],
	['garlic', ['head']],
	['cilantro', ['bunch']],
	['parsley', ['bunch']],
	['scallions', ['bunch']],
	['kale', ['bunch']],
	['bread', [each]],
	['tortillas', ['pack']],
	['rice', ['bag', 'lb']],
	['flour', ['bag']],
	['sugar', ['bag']],
	['tofu', ['pack']],
	['peanut butter', ['jar']],
	['almond butter', ['jar']],
])

// The units a line's food is sold in.
export function shoppingUnitsFor(line: string): readonly string[] {
	const food = foodOf(line)
	const own = food && unitsByFood.get(catalogName(food))

	if (own) return own

	// Counted food sold one by one; canned food keeps its aisle's cans and jars.
	if (food?.kind === 'count' && food.category !== 'cans')
		return [each, 'lb', 'bag']

	return unitsByAisle[food?.category ?? ingredientCategory(line)]
}

// How much each weight is, in grams, to move between them.
const grams = new Map([
	['g', 1],
	['kg', 1000],
	['oz', 28.35],
	['lb', 453.6],
])

// A weight rounded to what a counter or a scale would say.
function roundWeight(quantity: number, unit: string) {
	if (unit === 'g') return Math.max(50, Math.round(quantity / 50) * 50)

	if (unit === 'oz') return Math.max(1, Math.round(quantity))

	return Math.max(0.5, Math.round(quantity * 4) / 4)
}

// What a unit starts at when it is picked: one of most things, a usual
// pack's worth by weight.
const startAt = new Map([
	['g', 500],
	['oz', 8],
])

// A recipe's measures, which no shop sells by.
const measures = new Set(['tsp', 'tbsp', 'cup', 'pinch', 'ml', 'l', 'clove'])

// The line in another unit. Between weights it converts ("2 lb" is "900
// g"); anything else starts over at that unit's usual amount, since a number
// meant in pounds means nothing in cans. Picking the unit it has does
// nothing.
export function setShoppingUnit(line: string, unit: string) {
	const target = unit === each ? '' : unit
	const amount = amountOf(line)
	const rest = amount ? amount.rest : line.trim()

	if (amount && amount.unit === target) return line

	const from = amount ? grams.get(amount.unit) : undefined
	const to = grams.get(target)

	if (amount && from && to)
		return withAmount(
			roundWeight((amount.quantity * from) / to, target),
			target,
			rest,
		)

	return withAmount(startAt.get(target) ?? 1, target, rest)
}

// How far one tap moves a weight.
function weightStep(quantity: number, unit: string) {
	if (unit === 'g') return quantity < 100 ? 10 : 50

	if (unit === 'oz') return 1

	return 0.5
}

// The line one step up or down. A whole thing steps by one and never below
// one, so "1 lime" stays a lime and never becomes three quarters of one; a
// weight steps by half a pound or fifty grams. A recipe's measure becomes
// the food's first shopping unit, since "3 tbsp butter" is no way to buy it.
export function stepShopping(line: string, by: 1 | -1) {
	const amount = amountOf(line)

	if (!amount) return by > 0 ? `1 ${line.trim()}` : line

	const { quantity, unit, rest } = amount

	if (measures.has(unit))
		return setShoppingUnit(
			withAmount(1, '', rest),
			shoppingUnitsFor(rest)[0] ?? each,
		)

	if (grams.has(unit)) {
		const step = weightStep(by > 0 ? quantity : quantity - 1e-6, unit)

		const next =
			by > 0
				? Math.floor(quantity / step + 1e-6) * step + step
				: Math.ceil(quantity / step - 1e-6) * step - step

		return withAmount(Math.max(step, next), unit, rest)
	}

	const next = by > 0 ? Math.floor(quantity) + 1 : Math.ceil(quantity) - 1

	return withAmount(Math.max(1, next), unit, rest)
}

// How far an amount to buy is from what the recipe asks, in the unit being
// bought: one more lime is "1", half a pound less is "½ lb". Nothing when
// they're the same, or in units that don't compare.
export function amountApart(buying: string, asked: string) {
	const now = amountOf(buying)
	const was = amountOf(asked)

	if (!now || !was || now.unit !== was.unit) return undefined

	const by = Math.round(Math.abs(now.quantity - was.quantity) * 100) / 100

	if (!by) return undefined

	return {
		more: now.quantity > was.quantity,
		by: withAmount(by, now.unit, ''),
	}
}

// What a shop sells a food in, between a count and the food, after any size
// in brackets: "2 (15-ounce) cans beans", "1 jar of salsa".
const heldIn =
	/^(?:\([^()]*\)\s*)?(cans?|jars?|bottles?|packages?|packs?|boxes|box|bags?|cartons?|tubs?)\s+(?:of\s+)?/i

// The units a shop sells by, which a recipe asks for as they are bought.
const soldBy = new Set([
	'dozen',
	'can',
	'pack',
	'bag',
	'box',
	'jar',
	'bottle',
	'carton',
	'gallon',
	'bunch',
	'head',
])

// Whether a unit is a container, which counts as one of another when there's no
// telling how they compare: a bag of spinach and 2 bunches are 3 to buy.
export const isContainer = (unit: string) =>
	soldBy.has(unit) && unit !== 'dozen' && unit !== 'gallon'

// What a recipe's line says is bought, and how many: 2 cans for "2 (15-oz) cans
// beans", and nothing for "2 cups broth".
function soldAs(line: string): Need | undefined {
	const amount = amountOf(line)

	if (!amount) return undefined

	const held = amount.unit ? undefined : heldIn.exec(amount.rest)?.[1]

	// "cans" and "can" are one unit; a tub isn't one of the list's.
	const unit = held ? (amountOf(`1 ${held} x`)?.unit ?? '') : amount.unit

	return soldBy.has(unit) ? { quantity: amount.quantity, unit } : undefined
}

// The food alone, short enough to name a row: sizes and containers off, and
// whatever follows a comma left in the kitchen. "(2½-pound) rotisserie
// chicken, skin and bones discarded" is rotisserie chicken.
function foodAlone(text: string) {
	// "1 jar of salsa" leaves "of salsa" once the jar is taken off.
	const subject = ingredientSubject(text.replace(/^of\s+/i, ''))
	let depth = 0
	let end = subject.length

	for (let at = 0; at < subject.length; at++) {
		const char = subject[at]

		if (char === '(') depth += 1
		else if (char === ')') depth = Math.max(0, depth - 1)
		// "1,000 g" is one number.
		else if (
			char === ',' &&
			depth === 0 &&
			!/^\d{3}/.test(subject.slice(at + 1))
		) {
			end = at
			break
		}
	}

	const head = subject
		.slice(0, end)
		.replace(/\s*\([^()]*\)$/, '')
		.trim()

	return head || subject
}

// What's counted in the kitchen and not sold.
const kitchenPieces = /^(?:sprigs?|stems?|leaves|stalks?|ribs?)\s+(?:of\s+)?/i

const cupsOf = (line: string) => {
	const amount = amountOf(line)

	return amount?.unit === 'cup' ? amount.quantity : 0
}

// How much of a food a recipe's line takes, before it's rounded to what a shop
// sells: "3 onions" is 3, and 2 tbsp of parsley an eighth of a bunch.
function needOf(asked: string) {
	// "Juice of 2 limes" is bought as 2 limes, and "1,000 g" is one number.
	const line = asked
		.replace(/^\s*(?:the\s+)?(?:juice|zest)\s+(?:of|from)\s+/i, '')
		.replace(/(\d),(?=\d{3}\b)/g, '$1')

	// "1-2 chiles" buys the most it might take.
	const bought = shoppingLine(line).replace(
		/^\d+\s*(?:-|–|to)\s*(\d+)\s+/,
		'$1 ',
	)

	const amount = amountOf(bought)

	// Sprigs and leaves are counted in the kitchen, not sold: "10 sprigs
	// thyme" is bought like a spoonful of it.
	const kitchenCount =
		!!amount && !amount.unit && kitchenPieces.test(amount.rest)

	const name = foodAlone(
		(amount ? amount.rest : bought).replace(kitchenPieces, ''),
	)

	// Cloves come off a head, and a pound of pasta is a bag: the list says so
	// already, but not how much of it is taken.
	const share = shareOf(line)
	const resold = !!amount?.unit && amount.unit !== amountOf(line)?.unit

	const sold = soldAs(line)

	if (sold) return { name: foodAlone(name.replace(heldIn, '')), ...sold }

	if (freshHerb(line)) return { name, quantity: share ?? 1, unit: 'bunch' }

	if (amount && resold && share !== undefined)
		return { name, quantity: share, unit: amount.unit }

	if (amount && !measures.has(amount.unit) && !kitchenCount) {
		// "2 (15-ounce) cans beans" is bought as 2 cans.
		const held = amount.unit ? undefined : heldIn.exec(amount.rest)

		return {
			name: foodAlone(held ? amount.rest.slice(held[0].length) : amount.rest),
			quantity: amount.quantity,
			unit: amount.unit || (held?.[1] ?? ''),
		}
	}

	const unit = shoppingUnitsFor(name)[0] ?? each

	return {
		name,
		// Not known to fit in less, it takes one: a cup of chopped onion is an onion.
		quantity: share ?? (leavesSome(line) ? Math.max(0.25, cupsOf(line)) : 1),
		unit: unit === each ? '' : unit,
	}
}

type Need = { quantity: number; unit: string }

// No shop sells half an onion, or a third of a bunch.
const rounded = ({ quantity, unit }: Need) =>
	grams.has(unit) ? quantity : Math.max(1, Math.ceil(quantity - 0.05))

// A recipe line as a shop sells it, the food and how much to take home, for
// a list beside the recipe: "1/3 tsp ground cumin" is cumin, 1 jar; "2 lb
// short ribs" is short ribs, 2 lb; "3 onions" is onions, 3.
export function buyingAmount(line: string) {
	const need = needOf(line)

	return { name: need.name, amount: withAmount(rounded(need), need.unit, '') }
}

// Weights in different units as one, in the first's, rounded up to what a scale
// would say. Nothing when one of them isn't a weight.
export function addWeights(needs: readonly Need[]): Need | undefined {
	const unit = needs[0]?.unit ?? ''
	const to = grams.get(unit)
	let total = 0

	for (const need of needs) {
		const from = grams.get(need.unit)

		if (!from || !to) return undefined
		total += (need.quantity * from) / to
	}

	const step = unit === 'g' ? 50 : unit === 'oz' ? 1 : 0.25

	// Two grams over is only how the units convert: 454 g is a pound.
	const least = to ? total - 2 / to : total

	return { unit, quantity: Math.ceil(least / step) * step }
}

// What several recipes' lines for one food take between them, in one unit, or
// nothing when theirs don't add up.
function needOfAll(lines: readonly string[]): Need | undefined {
	const needs = lines.map(needOf)
	const units = new Set(needs.map((need) => need.unit))

	if (units.size === 1) {
		const [unit = ''] = units

		return {
			unit,
			quantity: needs.reduce((sum, need) => sum + need.quantity, 0),
		}
	}

	const weight = addWeights(needs)

	if (weight) return weight

	// One by weight and one by the pack: both by the pack, where that's known. A
	// gallon is a measure of cartons.
	const pack = needs.find(
		(need) => !grams.has(need.unit) && need.unit !== 'gallon',
	)?.unit

	let quantity = 0

	for (const [at, need] of needs.entries()) {
		const share = need.unit === pack ? need.quantity : shareOf(lines[at] ?? '')

		if (pack === undefined || share === undefined) return undefined

		quantity += share
	}

	return pack === undefined ? undefined : { unit: pack, quantity }
}

// What to buy for all of a food's lines at once, however many recipes ask.
export function buyingForAll(lines: readonly string[]) {
	const need = needOfAll(lines)

	return need && withAmount(rounded(need), need.unit, '')
}

// One line of the list that is enough for one more recipe: a bunch of parsley
// that has some left covers the next one's spoonful, and two that need most of a
// bunch take two. `wanted` is what the recipes it's for already ask of it. Only
// what's extra goes on, so an amount the cook changed is kept. Nothing when it
// can't be told.
export function enoughFor(
	onList: string,
	wanted: readonly string[],
	more: readonly string[],
) {
	const now = amountOf(onList)
	const before = needOfAll(wanted)
	const after = needOfAll([...wanted, ...more])

	if (!now || !wanted.length || !before || !after) return undefined

	if (before.unit !== after.unit || now.unit !== after.unit) return undefined

	const extra = rounded(after) - rounded(before)

	return withAmount(now.quantity + Math.max(0, extra), now.unit, now.rest)
}

// A line typed by hand, with enough on it for the recipes that take its food. It
// says nothing of what else it's for, so it's never less than what was typed.
// Nothing when it can't be told.
export function atLeast(onList: string, asks: readonly string[]) {
	const now = amountOf(onList)
	const asked = needOfAll(asks)

	if (!now || !asked) return undefined

	// One weight can be told in another's unit.
	const need =
		now.unit === asked.unit
			? asked
			: addWeights([{ quantity: 0, unit: now.unit }, asked])

	if (!need) return undefined

	return withAmount(Math.max(now.quantity, rounded(need)), now.unit, now.rest)
}
