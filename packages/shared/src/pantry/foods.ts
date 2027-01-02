import { catalogSections, categoryKey } from './catalog'
import type { PantryCategory, PantryLevel } from './model'

// One food behind every line that names it: "2 cloves garlic, minced" on a
// recipe, "garlic" on the grocery list and "garlic" in the pantry are all the
// food `garlic`. Each food says how a kitchen keeps it:
//
// - kind: `stock` is kept by level alone (have it, running low, out), as
//   salt or flour is; `count` may also keep a number, as eggs or cans do.
// - staple: bought to keep, not for one meal. A staple goes back into the
//   pantry after shopping; short rib bought for a braise does not.
// - packs: the sizes it comes in, offered as quick adds (a dozen eggs).
export type Food = {
	key: string
	name: string
	category: PantryCategory
	kind: 'stock' | 'count'
	staple: boolean
	packs: readonly number[]
	// The catalog's food it's a kind of, sold, kept and measured the same way.
	kindOf?: string
	// The food it does for where a recipe asks for that.
	doesFor?: string | undefined
}

// The name the catalog's facts about a food go by: arborio keeps as rice does.
export const catalogName = (food: Food) => food.kindOf ?? food.name

// Fresh food is bought for a meal, unless it is one of the few a kitchen
// keeps on hand.
const freshCategories = new Set<PantryCategory>(['meat', 'vegetables', 'fruit'])

const keptFresh = new Set([
	'onions',
	'red onion',
	'garlic',
	'shallots',
	'potatoes',
	'sweet potatoes',
	'carrots',
	'celery',
	'fresh ginger',
	'lemons',
	'limes',
])

// Shelf-stable sections still hold a few things bought for one dish.
const boughtForOne = new Set([
	'buttermilk',
	'ricotta',
	'goat cheese',
	'brie',
	'gruyere',
])

// Foods counted one by one, with the packs they come in.
const counted = new Map<string, readonly number[]>([
	['eggs', [12, 18]],
	['lemons', []],
	['limes', []],
	['oranges', []],
	['apples', []],
	['bananas', []],
	['pears', []],
	['peaches', []],
	['mango', []],
	['avocados', []],
	['onions', []],
	['red onion', []],
	['bell peppers', []],
	['cucumbers', []],
	['canned tomatoes', []],
	['tomato paste', []],
	['black beans', []],
	['chickpeas', []],
	['kidney beans', []],
	['butter beans', []],
	['coconut milk', []],
	['canned tuna', []],
])

// Kinds of a food the catalog has only one of, too unlike it to stand in for
// it: having cremini mushrooms says nothing of the dried porcini. Each is told by
// words that name no other food, so oyster mushrooms need both of theirs.
const mushroomKinds: readonly (readonly [RegExp, string])[] = [
	[/\b(?:white|button)\b/i, 'mushrooms'],
	[/\b(?:cremini|crimini|baby\s+bellas?)\b/i, 'cremini mushrooms'],
	[/\bportobell[oa]s?\b/i, 'portobello mushrooms'],
	[/\bshii?takes?\b/i, 'shiitake mushrooms'],
	[/\bporcinis?\b/i, 'porcini mushrooms'],
	[/\bchanterelles?\b/i, 'chanterelle mushrooms'],
	[/\b(?:maitakes?|hen[-\s]of[-\s]the[-\s]woods?)\b/i, 'maitake mushrooms'],
	[/\benokis?\b/i, 'enoki mushrooms'],
	[/\b(?:shimejis?|beech)\b/i, 'beech mushrooms'],
	[/\bmorels?\b/i, 'morel mushrooms'],
	[/\bking\s+(?:oyster|trumpet)\b/i, 'king oyster mushrooms'],
	[/(?<!\bking\s+)\boyster\b/i, 'oyster mushrooms'],
]

const mushroom = (name: string): Food => ({
	key: categoryKey(name),
	name,
	category: name.startsWith('dried') ? 'other' : 'vegetables',
	kind: 'stock',
	// Dried, they're kept for the next risotto.
	staple: name.startsWith('dried'),
	packs: [],
})

const pearlOnions: Food = {
	key: categoryKey('pearl onions'),
	name: 'pearl onions',
	category: 'vegetables',
	kind: 'stock',
	staple: false,
	packs: [],
}

// Which mushrooms a line asks for, when it isn't plain ones. One that takes any
// of several ("cremini or shiitake") asks for mushrooms.
function mushroomNamed(line: string) {
	if (!/\bmushrooms?\b/i.test(line)) return undefined

	const kinds = mushroomKinds.filter(([words]) => words.test(line))
	const name = kinds.length === 1 && kinds[0] ? kinds[0][1] : 'mushrooms'
	const dried = /\bdried\b/i.test(line)

	return name === 'mushrooms' && !dried
		? undefined
		: mushroom(dried ? `dried ${name}` : name)
}

const riceOf = (name: string, doesFor?: string): Food => ({
	key: categoryKey(name),
	name,
	category: 'grains',
	kind: 'stock',
	staple: true,
	packs: [],
	kindOf: 'rice',
	doesFor,
})

const arborio = riceOf('arborio rice', 'carnaroli rice')

// Kinds of rice, kept by their own names. Any risotto rice does for another, and
// basmati for plain rice, but nobody makes a risotto with basmati.
const riceKinds: readonly (readonly [RegExp, Food])[] = [
	[/\barborio\b/i, arborio],
	[/\bcarnaroli\b/i, riceOf('carnaroli rice', 'arborio rice')],
	[/\bbasmati\b/i, riceOf('basmati rice', 'rice')],
	[/\bjasmine\b/i, riceOf('jasmine rice', 'rice')],
	[/\bsushi\b/i, riceOf('sushi rice')],
	[/\b(?:sticky|glutinous)\s+rice\b/i, riceOf('sticky rice')],
	[/\bwild\s+rice\b/i, riceOf('wild rice')],
	[/\b(?:black|forbidden)\s+rice\b/i, riceOf('black rice')],
]

// Which rice a line asks for, when it isn't plain. One that takes any of several
// ("basmati or jasmine") asks for rice, unless each does for the first.
function riceNamed(line: string) {
	const kinds = riceKinds.flatMap(([words, food]) =>
		words.test(line) ? [food] : [],
	)

	// Risotto rice with no kind said.
	if (!kinds.length && /\brisotto\b/i.test(line)) return arborio

	const [first, ...others] = kinds

	return others.every((food) => food.doesFor === first?.name)
		? first
		: undefined
}

const foods: readonly Food[] = catalogSections.flatMap(({ id, items }) =>
	items.map((name) => ({
		key: categoryKey(name),
		name,
		category: id,
		kind: counted.has(name) ? ('count' as const) : ('stock' as const),
		staple: freshCategories.has(id)
			? keptFresh.has(name)
			: !boughtForOne.has(name),
		packs: counted.get(name) ?? [],
	})),
)

// Longest first, so coconut milk is found before milk.
const byLength = [...foods].sort((a, b) => b.key.length - a.key.length)

// The food a line names, if the catalog knows it. Matches whole words after
// the same plural and accent folding the catalog uses, and treats "a can of"
// as canned: "1 (15-ounce) can chickpeas" is chickpeas, "2 cans tomatoes" is
// canned tomatoes. A food named only to say how little of it there is
// ("low-salt", "reduced-sodium", "sugar-free") is not the food, and stock is
// broth: "½ low-salt vegetable stock cube" is vegetable broth, never salt.
// Bread crumbs are breadcrumbs, never bread, and green onions are scallions,
// never onions.
export function foodOf(line: string): Food | undefined {
	// What more of it is for isn't the food: "½ tsp salt, plus salt for cooking
	// pasta" is salt. Unless that's where the food is: "1 cup plus 2 tbsp flour".
	const first = line.replace(/\bplus\b.*$/i, '')

	return (first === line ? undefined : foodNamed(first)) ?? foodNamed(line)
}

const stockWords = /\b(?:stock|bouillon)\b/gi

// A line's words, to look for a name in: stock is broth here too, so stock kept
// with no more said is any broth a recipe asks for.
const wordsOf = (line: string) => categoryKey(line.replace(stockWords, 'broth'))

function foodNamed(line: string) {
	const text = ` ${categoryKey(
		line
			.replace(/\b(?:low|lower|reduced|less|no)[-\s]+\p{L}+/giu, ' ')
			.replace(/\b\p{L}+-free\b/giu, ' ')
			.replace(stockWords, 'broth')
			// The peas, not the sugar.
			.replace(/\bsugar[-\s]+snaps?\b/gi, 'snap')
			.replace(/\bbread\s+crumbs\b/gi, 'breadcrumbs')
			.replace(/\b(?:green|spring|salad)\s+onions?\b/gi, 'scallions')
			// A can of paste or sauce isn't canned tomatoes.
			.replace(/\bcans?\s+(?:of\s+)?(?=tomato\s+(?:paste|sauce)\b)/gi, '')
			// However they're cut, or whoever cans them: "1 can whole peeled tomatoes".
			.replace(
				/\b(?:cans?|canned|tins?|tinned)\b(?:\s*\([^)]*\))?\s+(?:of\s+)?(?:[\p{L}'’-]+\s+){0,4}?tomato(?:es)?\b(?!\s+(?:paste|sauce|pur[ée]e|soup|juice)\b)/giu,
				'canned tomatoes',
			)
			.replace(/\bcans?\b/gi, 'canned'),
	)} `

	const food = byLength.find(({ key }) => text.includes(` ${key} `))

	if (food?.name === 'mushrooms') return mushroomNamed(line) ?? food

	if (food?.name === 'rice') return riceNamed(line) ?? food

	// Named for short: "1 cup arborio".
	if (!food && /\b(?:arborio|carnaroli|basmati)\b/i.test(line))
		return riceNamed(line)

	// Whole in a braise, never chopped in for an onion.
	if (food?.name === 'onions' && /\bpearl\b/i.test(line)) return pearlOnions

	return food
}

// Each pantry item's food, worked out once for its name: a shelf of recipes
// asks the same pantry about every line, and naming each item's food is the
// slow part.
const itemFoods = new WeakMap<
	{ name: string },
	{ name: string; food: Food | undefined }
>()

function foodOfItem(item: { name: string }) {
	const known = itemFoods.get(item)

	if (known?.name === item.name) return known.food

	const food = foodOf(item.name)

	itemFoods.set(item, { name: item.name, food })

	return food
}

// The pantry item a recipe or grocery line asks for. A food the catalog
// knows matches the same food, so "2 cloves garlic" finds garlic and coconut
// milk never finds milk. Anything else matches by its name's words: "2 lb
// short ribs" finds the short ribs the cook typed in.
export function findInPantry<Item extends { name: string }>(
	line: string,
	pantry: readonly Item[],
) {
	const food = foodOf(line)
	const words = ` ${wordsOf(line)} `

	return pantry.find((item) => {
		const kept = foodOfItem(item)

		if (kept) return kept.key === food?.key

		const name = wordsOf(item.name)

		return name.length > 0 && words.includes(` ${name} `)
	})
}

type HeldItem = { name: string; level: PantryLevel; stale?: boolean }

const isHome = (item: HeldItem) => item.level !== 'out' && !item.stale

// What's home that does for a recipe's food without being it: "1 cup rice" takes
// the basmati. Only for asking what's home: bought or typed in, rice is never the
// basmati.
export function standInsFor<Item extends HeldItem>(
	line: string,
	pantry: readonly Item[],
) {
	const food = foodOf(line)

	return food
		? pantry.filter(
				(item) => isHome(item) && foodOfItem(item)?.doesFor === food.name,
			)
		: []
}

// The pantry item a recipe's line would use: its own food, or when that isn't
// home, one that does for it.
export function findForRecipe<Item extends HeldItem>(
	line: string,
	pantry: readonly Item[],
) {
	const own = findInPantry(line, pantry)

	return own && isHome(own) ? own : (standInsFor(line, pantry)[0] ?? own)
}

// About how many days a food keeps from the day it is bought, stored as a
// kitchen usually stores it: rough estimates, to sort what to use first, not
// food safety advice. A food without its own estimate takes its shelf's.
const shelfByCategory: Record<PantryCategory, number> = {
	spices: 730,
	meat: 3,
	dairy: 10,
	vegetables: 7,
	fruit: 7,
	grains: 365,
	cans: 730,
	sauces: 365,
	frozen: 240,
	other: 180,
}

const shelfByFood = new Map<string, number>([
	// Grains and baking
	['salt', 3650],
	['sugar', 3650],
	['brown sugar', 730],
	['powdered sugar', 730],
	['honey', 3650],
	['maple syrup', 365],
	['rice', 1460],
	['brown rice', 180],
	['pasta', 730],
	['spaghetti', 730],
	['flour', 365],
	['baking soda', 730],
	['baking powder', 365],
	['yeast', 120],
	['oats', 365],
	['bread', 5],
	['tortillas', 14],
	['cereal', 180],
	['crackers', 180],
	// Dairy and eggs
	['eggs', 35],
	['milk', 7],
	['oat milk', 10],
	['almond milk', 10],
	['butter', 60],
	['heavy cream', 10],
	['half and half', 10],
	['buttermilk', 14],
	['sour cream', 14],
	['yogurt', 14],
	['greek yogurt', 14],
	['cream cheese', 21],
	['cottage cheese', 7],
	['ricotta', 7],
	['cheddar', 30],
	['mozzarella', 10],
	['parmesan', 120],
	['feta', 21],
	['goat cheese', 14],
	['brie', 10],
	['gruyere', 30],
	// Vegetables and herbs
	['onions', 30],
	['red onion', 30],
	['garlic', 90],
	['shallots', 30],
	['potatoes', 30],
	['sweet potatoes', 21],
	['carrots', 21],
	['celery', 14],
	['fresh ginger', 21],
	['cabbage', 30],
	['scallions', 7],
	['jalapeños', 10],
	['bell peppers', 7],
	['tomatoes', 5],
	['cherry tomatoes', 7],
	['cucumbers', 7],
	['zucchini', 7],
	['eggplant', 7],
	['mushrooms', 5],
	['dried mushrooms', 365],
	['broccoli', 5],
	['cauliflower', 7],
	['brussels sprouts', 7],
	['green beans', 5],
	['asparagus', 4],
	['corn', 3],
	['peas', 4],
	['spinach', 5],
	['kale', 7],
	['lettuce', 5],
	['arugula', 4],
	['avocados', 4],
	['cilantro', 5],
	['parsley', 7],
	['fresh basil', 4],
	['fresh thyme', 10],
	// Fruit
	['apples', 30],
	['bananas', 5],
	['lemons', 21],
	['limes', 21],
	['oranges', 21],
	['strawberries', 4],
	['blueberries', 7],
	['raspberries', 3],
	['grapes', 7],
	['cherries', 5],
	['peaches', 5],
	['pears', 7],
	['pineapple', 4],
	['mango', 5],
	['watermelon', 7],
	['kiwi', 14],
	['raisins', 180],
	// Meat, fish and the like
	['bacon', 7],
	['sausage', 4],
	['chorizo', 21],
	['ham', 5],
	['prosciutto', 21],
	['salami', 21],
	['hot dogs', 7],
	['deli turkey', 5],
	['steak', 3],
	['brisket', 3],
	['lamb', 3],
	['tuna steak', 2],
	['salmon', 2],
	['shrimp', 2],
	['cod', 2],
	['tilapia', 2],
	['scallops', 2],
	['tofu', 7],
	['tempeh', 10],
	// Cans and dry goods
	['peanut butter', 180],
	['almonds', 180],
	['walnuts', 180],
	['peanuts', 180],
	['lentils', 730],
	['olives', 365],
	['pickles', 365],
	// Oils and sauces
	['olive oil', 540],
	['vegetable oil', 365],
	['sesame oil', 365],
	['soy sauce', 730],
	['fish sauce', 730],
	['white vinegar', 1825],
	['balsamic vinegar', 1825],
	['red wine vinegar', 1825],
	['rice vinegar', 1825],
	['apple cider vinegar', 1825],
	['hot sauce', 365],
	['sriracha', 365],
	['ketchup', 180],
	['mustard', 365],
	['dijon', 365],
	['mayonnaise', 60],
	['pesto', 7],
	['salsa', 14],
	['tahini', 180],
	['jam', 180],
	['vanilla extract', 1825],
])

// Whether a kitchen keeps a food on hand, as salt and canned beans are,
// rather than buying it for a meal. One the catalog doesn't know goes by
// its section: anything but fresh is kept.
export function keptOnHand(name: string, category: PantryCategory) {
	const food = foodOf(name)

	return food ? food.staple : !freshCategories.has(category)
}

// What nearly every kitchen has: spices, and a few it cooks everything with.
// A recipe takes these to be home until the cook says otherwise.
const basics = new Set([
	'olive oil',
	'vegetable oil',
	'flour',
	'sugar',
	'baking soda',
	'baking powder',
	'cornstarch',
	'soy sauce',
	'white vinegar',
])

export function isBasic(name: string, category: PantryCategory) {
	const food = foodOf(name)

	return food
		? food.category === 'spices' || basics.has(food.name)
		: category === 'spices' ||
				(/\b(?:oil|cooking spray)\b/i.test(name) &&
					// Bought for a dish, not kept for frying.
					!/\b(?:coconut|chili|chilli|truffle|walnut|hazelnut|pistachio|palm)\b/i.test(
						name,
					))
}

// How long a food keeps, in days, from the day it was bought.
export function shelfLife(name: string, category: PantryCategory) {
	// Kept frozen, whatever it is called: "frozen salmon" is not fresh salmon.
	if (category === 'frozen') return shelfByCategory.frozen

	const food = foodOf(name)

	return (
		(food && shelfByFood.get(catalogName(food))) ??
		shelfByCategory[food?.category ?? category]
	)
}

// Food that keeps a month or less spoils: it is dated from the day it was
// bought, and says how long ago that was.
const spoilsWithin = 30

// Whether a food just bought is the kind that spoils.
export const spoilsSoon = (name: string, category: PantryCategory) =>
	shelfLife(name, category) <= spoilsWithin

// How many days a cook's word about a food that keeps longer holds, before
// it is worth a check that it is still there.
const trustedFor = 120

const day = 86_400_000

// What the pantry can still say of an item, and how many days it has left.
// Food that spoils is fresh until its days are up and a day more; then a
// staple is stale (probably bought again, worth a check) and anything else
// has expired, since the meal it was for has likely eaten it. Food that
// keeps is fresh while the cook's word holds, then stale.
export function shelfState(
	item: {
		name: string
		category: PantryCategory
		confirmedAt: Date
		boughtAt: Date
		frozenAt?: Date | null | undefined
	},
	now: Date,
) {
	// Put in the freezer, it keeps as frozen food does, from the day it went in.
	const frozen = item.frozenAt ?? undefined

	const keeps = frozen
		? shelfLife(item.name, 'frozen')
		: shelfLife(item.name, item.category)

	const spoils = keeps <= spoilsWithin
	const staple = keptOnHand(item.name, item.category)
	const bought = (now.getTime() - (frozen ?? item.boughtAt).getTime()) / day
	const confirmed = (now.getTime() - item.confirmedAt.getTime()) / day

	const state = spoils
		? bought <= keeps + 1
			? 'fresh'
			: staple
				? 'stale'
				: 'expired'
		: confirmed <= trustedFor
			? 'fresh'
			: 'stale'

	return {
		state,
		spoils,
		// Kept on hand, rather than bought for a meal.
		staple,
		daysLeft: Math.max(0, Math.ceil(keeps - bought)),
		// Freezing keeps food longer, not bought more recently.
		boughtDaysAgo: Math.max(
			0,
			Math.floor((now.getTime() - item.boughtAt.getTime()) / day),
		),
	} as const
}

// A count says the level on its own: none is out, a few is running low (a
// quarter of the smallest pack, so three eggs of a dozen), more is plenty.
export function levelForCount(count: number, food: Food | undefined) {
	const few = Math.max(1, Math.floor((food?.packs[0] ?? 0) / 4))

	const level: PantryLevel =
		count <= 0 ? 'out' : count <= few ? 'low' : 'plenty'

	return level
}

// Words around a food that say how much or how it should be, not what it is,
// as the catalog folds them: "plus" reads "plu".
const measures = new Set(
	`a an of or and as for to at plu about approximately more extra additional
	needed taste divided reserved optional serve serving garnish few some splash dash handful drop
	cup c tablespoon tbsp tbs t teaspoon tsp ml millilitre milliliter l litre
	liter quart qt pint gallon oz ounce fl fluid g gram kg lb pound
	warm hot cold boiling lukewarm iced chilled cool cooled very room
	temperature filtered tap salted`.split(/\s+/),
)

const freeFood = new Set(['water', 'ice', 'cube'])

// Lines nobody shops for: water from the tap and ice from the freezer, however
// the recipe measures or warms them. Pasta water and cooking water come from
// the pot. Coconut water, rose water or sparkling water still go on the list.
export function neverBuy(line: string) {
	const words = categoryKey(
		line.replace(/\b(pasta|cooking)\s+water\b/gi, 'water'),
	)
		.split(' ')
		.filter((word) => word && !/^\p{N}+$/u.test(word) && !measures.has(word))

	return words.length > 0 && words.every((word) => freeFood.has(word))
}
