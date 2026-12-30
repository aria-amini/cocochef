import { expect, test } from 'vite-plus/test'

import { boughtMore, leavesSome } from './leftovers'

test.each([
	'2 tbsp chopped parsley',
	'fresh parsley, for garnish',
	'¼ cup chopped cilantro',
	'½ onion',
	'½ bunch cilantro',
	'10 basil leaves',
	'3 sprigs thyme',
	'a handful of parsley',
])('some is left of %s', (line) => {
	expect(leavesSome(line)).toBe(true)
})

test.each([
	'1 whole cilantro',
	'1 bunch cilantro',
	'1 lb shrimp',
	'½ lb shrimp',
	'2 cups heavy cream',
	'3 onions',
	'chicken thighs',
])('%s is used up', (line) => {
	expect(leavesSome(line)).toBe(false)
})

test('knows when more was bought than a recipe needs', () => {
	expect(boughtMore('2 bunches cilantro', ['1 bunch cilantro'])).toBe(true)
	expect(
		boughtMore('2 bunches cilantro', ['1 bunch cilantro', '1 bunch cilantro']),
	).toBe(false)
	expect(boughtMore('1 bunch cilantro', ['1 bunch cilantro'])).toBe(false)
	expect(boughtMore('cilantro', ['1 bunch cilantro'])).toBe(false)
})
