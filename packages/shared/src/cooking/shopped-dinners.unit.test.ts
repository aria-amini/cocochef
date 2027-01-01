import { expect, test } from 'vite-plus/test'

import { shoppedDinners } from './shopped-dinners'

const dinner = (recipeId: string, more = {}) => ({
	recipeId,
	ingredients: ['1 onion', '1 bunch cilantro'],
	skipped: new Array<string>(),
	cooking: false,
	...more,
})

const line = (recipeId: string, text: string, inCart: boolean) => ({
	id: `${recipeId}-${text}`,
	text,
	recipes: [{ id: recipeId, title: recipeId, made: true }],
	brand: null,
	inCart,
	createdAt: new Date(),
})

test.each([
	['all of it bought', {}, true, ['a']],
	['some still to buy', {}, false, []],
	['on the stove already', { cooking: true }, true, []],
])('a dinner with %s', (_, more, both, ready) => {
	expect(
		shoppedDinners(
			[dinner('a', more)],
			[line('a', '1 onion', true), line('a', '1 bunch cilantro', both)],
			[],
		),
	).toEqual(ready)
})

test('a dinner is ready without the food left out of it', () => {
	expect(
		shoppedDinners(
			[dinner('a', { skipped: ['1 bunch cilantro'] })],
			[line('a', '1 onion', true)],
			[],
		),
	).toEqual(['a'])
})

test('a dinner nothing was bought for is not news', () => {
	expect(
		shoppedDinners([dinner('a')], [line('b', '1 onion', true)], []),
	).toEqual([])
})
