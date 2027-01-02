import { expect, test } from 'vite-plus/test'

import { shopFor } from './use-recipe-shop'

const adds = (...lines: string[]) =>
	shopFor('a', lines, [], []).rows.map((row) => row.adds)

const listed = (text: string) => [
	{
		id: 'line',
		text,
		recipes: [{ id: 'b', title: 'b', made: true }],
		brand: null,
		inCart: false,
		createdAt: new Date(),
	},
]

test.each([
	[['2 sprigs fresh thyme', '4 sprigs thyme'], ['1 bunch fresh thyme']],
	[['10 sprigs thyme', '8 fresh thyme sprigs'], ['2 bunches thyme']],
	[['1 onion, diced', '2 onions, sliced'], ['3 onion']],
	[['1 onion', '1 cup diced onion'], ['2 onion']],
	[['1 lb chicken thighs', '8 oz chicken thighs'], ['1 ½ lb chicken thighs']],
	[['1 lemon', 'juice of 2 lemons'], ['3 lemon']],
])('a recipe asking in two sections for %j buys %j', ([one, two], bought) => {
	expect(adds('## Sauce', one!, '## Main', two!)).toEqual(bought)
})

test.each([
	[['1 red bell pepper', '1 green bell pepper']],
	[['1 can black beans', '1 lb dried black beans']],
	// No telling how many a pound is.
	[['2 onions', '1 lb onions']],
	[['1 tsp dried thyme', '4 sprigs thyme']],
])('%j are bought apart', (lines) => {
	expect(adds(...lines)).toHaveLength(2)
})

test.each(['1 bunch thyme', '1 bunch fresh thyme', 'thyme'])(
	'sprigs go on the %s another recipe listed',
	(text) => {
		for (const line of ['4 sprigs thyme', '4 sprigs fresh thyme'])
			expect(
				shopFor('a', [line], [], listed(text)).rows[0]?.elsewhere?.id,
			).toBe('line')
	},
)

test.each([
	['1 tsp dried thyme', '1 bunch thyme'],
	['4 sprigs thyme', 'dried thyme'],
])('%s is not the %s on the list', (line, text) => {
	expect(
		shopFor('a', [line], [], listed(text)).rows[0]?.elsewhere,
	).toBeUndefined()
})

test('a line skipped on its own is not bought with the rest of its food', () => {
	const lines = ['1 onion, diced', '2 onions, sliced']

	const row = (skipped: string) =>
		shopFor('a', lines, [], [], [skipped]).rows[0]

	expect(row('2 onions, sliced')).toMatchObject({
		adds: '1 onion',
		asks: ['1 onion, diced'],
	})
	// The whole food is left out by its first line, and says what it would take.
	expect(row('1 onion, diced')).toMatchObject({ adds: '3 onion', asks: lines })
})
