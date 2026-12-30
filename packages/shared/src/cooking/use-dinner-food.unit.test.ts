import { expect, test } from 'vite-plus/test'

import { dinnerFood } from './use-dinner-food'

const dinner = (recipeId: string, ingredient: string) => ({
	recipeId,
	title: recipeId,
	ingredients: [ingredient],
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
