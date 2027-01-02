import { catalogName, foodOf } from '../pantry/foods'
import { ingredientCategory } from '../recipes/ingredient-groups'
import { amountOf } from '../recipes/ingredient-line'

// About how much of a food one of what a shop sells holds: by the spoonful as a
// recipe measures it, by the sprig, clove, stalk or stick, and by weight. On the low
// side, so a guess buys enough.
type Pack = { tbsp?: number; count?: number; grams?: number }

const herbBunch: Pack = { tbsp: 16, count: 20 }

const packs = new Map<string, Pack>([
	['parsley', herbBunch],
	['cilantro', herbBunch],
	['scallions', { tbsp: 12, count: 6 }],
	['garlic', { tbsp: 5, count: 10 }],
	['ginger', { tbsp: 6 }],
	['celery', { tbsp: 64, count: 8 }],
	['eggs', { count: 12 }],
	['butter', { tbsp: 32, count: 4, grams: 454 }],
	['heavy cream', { tbsp: 32 }],
	['half and half', { tbsp: 32 }],
	['milk', { tbsp: 128 }],
	['chicken broth', { tbsp: 29 }],
	['vegetable broth', { tbsp: 29 }],
	['parmesan', { tbsp: 32, grams: 200 }],
	['cheddar', { tbsp: 32, grams: 227 }],
	['mozzarella', { tbsp: 32, grams: 227 }],
	['flour', { tbsp: 280, grams: 2268 }],
	['sugar', { tbsp: 140, grams: 1814 }],
	['rice', { tbsp: 72, grams: 907 }],
	['spaghetti', { grams: 454 }],
	['pasta', { grams: 454 }],
])

// Herbs sold fresh by the bunch and dried by the jar.
const herbs = new Map<string, Pack>([
	['dill', { tbsp: 12, count: 12 }],
	['mint', { tbsp: 12, count: 40 }],
	['basil', { tbsp: 12, count: 30 }],
	['thyme', { tbsp: 4, count: 15 }],
	['rosemary', { tbsp: 4, count: 6 }],
	['sage', { tbsp: 6, count: 20 }],
	['chives', { tbsp: 6, count: 30 }],
])

// The catalog keeps some apart from the dried: "fresh thyme".
const herbOf = (line: string) =>
	herbs.get(foodOf(line)?.name.replace(/^fresh /, '') ?? '')

// Whether a line names the dried kind: "dried thyme".
export const saysDried = (line: string) => /\bdried\b/i.test(line)

// Whether a line asks for one of those fresh.
export const freshHerb = (line: string) =>
	!!herbOf(line) &&
	!saysDried(line) &&
	/\b(?:fresh|sprigs?|stems?|leaves|bunch(?:es)?|cups?|chopped|minced)\b/i.test(
		line,
	)

// A jar of a spice, and a bottle of oil or sauce.
const spiceJar: Pack = { tbsp: 7 }

const sauceBottle: Pack = { tbsp: 24 }

// Bought for frying as well as by the spoonful.
const oilBottle: Pack = { tbsp: 64 }

const spoons = new Map([
	['pinch', 0.02],
	['tsp', 1 / 3],
	['tbsp', 1],
	['cup', 16],
	['ml', 1 / 14.8],
	['l', 67.6],
	['gallon', 256],
])

const weights = new Map([
	['g', 1],
	['kg', 1000],
	['oz', 28.35],
	['lb', 453.6],
])

// A sprinkle, with no amount said.
const garnish = 0.1

function packOf(line: string) {
	const food = foodOf(line)
	const own = food && packs.get(catalogName(food))

	if (own) return own

	if (freshHerb(line)) return herbOf(line)

	const aisle = food?.category ?? ingredientCategory(line)

	if (aisle === 'spices') return spiceJar

	if (aisle !== 'sauces') return undefined

	return /\boil\b/i.test(food?.name ?? line) ? oilBottle : sauceBottle
}

// How much of one bunch, jar or pack a recipe's line takes: 2 tbsp of parsley is
// an eighth of a bunch. Nothing when it can't be told.
export function shareOf(line: string) {
	const pack = packOf(line)

	if (!pack) return undefined

	const amount = amountOf(line)

	if (!amount) return garnish

	const { quantity, unit, rest } = amount
	const spoon = spoons.get(unit)

	if (spoon) return pack.tbsp ? (quantity * spoon) / pack.tbsp : undefined

	const weight = weights.get(unit)

	if (weight) return pack.grams ? (quantity * weight) / pack.grams : undefined

	const pieces =
		unit === 'clove' ||
		(!unit && /\b(?:cloves?|sprigs?|stems?|leaves|stalks?|ribs?)\b/i.test(rest))

	const name = foodOf(line)?.name

	// Counted as they are, and butter by the stick.
	const whole =
		name === 'scallions' ||
		name === 'eggs' ||
		(name === 'butter' && /^sticks?\b/i.test(rest))

	if (pieces || (!unit && whole))
		return pack.count ? quantity / pack.count : undefined

	return undefined
}
