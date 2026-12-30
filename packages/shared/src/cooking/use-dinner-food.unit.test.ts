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
