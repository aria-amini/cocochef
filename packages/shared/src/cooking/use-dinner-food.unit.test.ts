import { expect, test } from 'vite-plus/test'

import { dinnerFood } from './use-dinner-food'

const dinner = (recipeId: string, ...ingredients: string[]) => ({
	recipeId,
	title: recipeId,
	ingredients,
	skipped: [],
})

const listedFor = (id: string, text: string) => [
	{
		id: 'line',
		text,
		recipes: [{ id, title: id, made: true }],
		brand: null,
		inCart: false,
		createdAt: new Date(),
	},
]

test.each([
	['2 onions', '2 onions', '2 onions', '6 onions'],
	// The second fits in the bunch, and the third doesn't.
	['1 bunch parsley', '2 tbsp parsley', '1 bunch parsley', '2 bunches parsley'],
])(
	'a line of %s for one dinner grows for two more',
	(text, second, third, enough) => {
		const first = text === '2 onions' ? text : '2 tbsp parsley'

		const offered = dinnerFood(
			[dinner('a', first), dinner('b', second), dinner('c', third)],
			listedFor('a', text),
			[],
		)

		expect(offered).toMatchObject([
			{
				text: enough,
				onto: 'line',
				covered: false,
				recipes: [{ id: 'b' }, { id: 'c' }],
			},
		])
	},
)

test('a food a dinner asks for twice counts twice', () => {
	const [garlic] = dinnerFood(
		[
			dinner('a', '2 garlic cloves', '2 cloves garlic, minced'),
			dinner('b', '8 cloves garlic'),
		],
		listedFor('a', '1 head garlic'),
		[],
	)

	expect(garlic?.text).toBe('2 heads garlic')
})

test.each([
	['1 onion', '5 onion'],
	['6 onions', undefined],
	// With no amount typed, there's no telling.
	['onions', undefined],
])('%s typed by hand, for a dinner that takes 5, offers %s', (typed, text) => {
	const [line] = listedFor('a', typed)

	const offered = dinnerFood(
		[dinner('a', '5 onions')],
		[{ ...line!, recipes: [] }],
		[],
	)

	expect(offered[0]?.text).toBe(text)
})

test.each([
	['500 g shrimp', '1 kg shrimp', '1000 g shrimp'],
	['1 lb shrimp', '454 g shrimp', undefined],
	['3 lb shrimp', '500 g shrimp', undefined],
])('%s typed by hand, for %s, offers %s', (typed, asks, text) => {
	const [line] = listedFor('a', typed)

	const offered = dinnerFood(
		[dinner('a', asks)],
		[{ ...line!, recipes: [] }],
		[],
	)

	expect(offered[0]?.text).toBe(text)
})

test.each([
	// The recipe's words for a can don't matter.
	[
		'2 (15-ounce) cans black beans',
		'2 cans black beans',
		'1 (15-ounce) can black beans',
		'3 cans black beans',
	],
	// A food the catalog doesn't know, at two weights.
	['2 lb short ribs', '2 lb short ribs', '3 lb short ribs', '5 lb short ribs'],
	['1 lb ground beef', '1 lb ground beef', '500 g ground beef', /^2¼|^2 ¼/],
	// By count and by weight: one more, since they can't be added.
	[
		'2 chicken breasts',
		'2 chicken breasts',
		'1 lb chicken breasts',
		'3 chicken breasts',
	],
])('%s listed as %s, and %s, take %s', (first, listed, second, enough) => {
	const [offer] = dinnerFood(
		[dinner('a', first), dinner('b', second)],
		listedFor('a', listed),
		[],
	)

	expect(offer).toMatchObject({ onto: 'line', recipes: [{ id: 'b' }] })
	expect(offer?.text).toMatch(enough)
})

test('fresh herbs and food only named like a basic are asked for', () => {
	const offered = dinnerFood(
		[
			dinner(
				'a',
				'2 sprigs fresh rosemary',
				'1 cup sugar snap peas',
				'¼ cup coconut oil',
				'1 tsp dried rosemary',
				'1 tbsp canola oil',
				'1 tsp sugar',
			),
		],
		[],
		[],
	)

	expect(offered.map((food) => food.name)).toEqual([
		'rosemary',
		'peas',
		'coconut oil',
	])
})

test('a line typed by hand that runs short is for every dinner that takes it', () => {
	const [line] = listedFor('a', '2 onions')

	const [offer] = dinnerFood(
		[dinner('a', '2 onions'), dinner('b', '2 onions')],
		[{ ...line!, recipes: [] }],
		[],
	)

	expect(offer).toMatchObject({
		text: '4 onions',
		recipes: [{ id: 'a' }, { id: 'b' }],
	})
})

// What adding everything offered leaves on the list.
function addedAll(dinners: ReturnType<typeof dinner>[]) {
	return dinnerFood(dinners, [], []).map(({ text, recipes }, index) => ({
		...listedFor('', text)[0]!,
		id: `line-${index}`,
		recipes: recipes.map((recipe) => ({ ...recipe, made: true })),
	}))
}

test.each([
	// Its own line is further down than another dinner's.
	[
		[
			dinner('a', '2 lemongrass stalks'),
			dinner(
				'b',
				'2 lemongrass stalks, trimmed and bruised with a knife',
				'2 lemongrass stalks, white part only',
			),
		],
	],
	[[dinner('a', '1 (6-ounce) can tomato paste')]],
	// As a shop sells it, it reads as another food.
	[[dinner('a', '1 lb. dried pasta (I like penne or spaghetti)')]],
])('nothing is offered again once it is all added', (dinners) => {
	expect(dinnerFood(dinners, addedAll(dinners), [])).toEqual([])
})

test('two of a dinner’s foods on one line are offered together', () => {
	const offered = dinnerFood(
		[
			dinner('a', '2 lemongrass stalks'),
			dinner(
				'b',
				'2 lemongrass stalks, trimmed and bruised with a knife',
				'2 lemongrass stalks, white part only',
			),
		],
		listedFor('a', '2 lemongrass stalks'),
		[],
	)

	expect(offered).toHaveLength(1)
	expect(offered[0]?.text).toBe('6 lemongrass stalks')
})

test.each([
	['1 (28-ounce) can tomatoes', '1 can tomatoes'],
	['1 (28-ounce) can whole peeled tomatoes', '1 can whole peeled tomatoes'],
	['1 (14.5-ounce) can diced tomatoes', '1 can diced tomatoes'],
])('fresh tomatoes and %s are two foods on the list', (can, sold) => {
	const both = [dinner('a', '3 tomatoes, diced', can)]

	const [fresh, canned] = addedAll(both)

	const left = (on: NonNullable<typeof fresh>) =>
		dinnerFood(both, [on], []).map(({ text, onto }) => [text, onto])

	expect(left(fresh!)).toEqual([[sold, undefined]])
	expect(left(canned!)).toEqual([['3 tomatoes', undefined]])
	expect(dinnerFood(both, [canned!, fresh!], [])).toEqual([])
})

test.each([
	// A cup is a carton, and a gallon two.
	['1 cup milk', '2 gallons milk', '5 cartons milk'],
	['2 gallons milk', '1 cup milk', '5 cartons milk'],
	// No telling how these compare, so neither is lost.
	['1 bag spinach', '2 bunches spinach', '3 bags spinach'],
])('dinners that need %s and %s buy enough for both', (first, second, text) => {
	expect(
		dinnerFood([dinner('a', first), dinner('b', second)], [], []),
	).toMatchObject([{ text }])
})

test('food skipped for one dinner leaves none for the next', () => {
	const first = {
		...dinner('a', '¾ onion', '½ onion, minced'),
		skipped: ['½ onion, minced'],
	}

	const [onion] = dinnerFood(
		[first, dinner('b', '½ onion')],
		listedFor('a', '1 onion'),
		[],
	)

	expect(onion).toMatchObject({ text: '2 onion', onto: 'line' })
})
