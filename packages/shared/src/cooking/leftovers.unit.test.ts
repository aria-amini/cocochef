import { expect, test } from 'vite-plus/test'

import { leavesSome } from './leftovers'

test.each([
	'2 tbsp chopped parsley',
	'fresh parsley, for garnish',
	'¼ cup chopped cilantro',
	'½ onion',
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
	'2 cups heavy cream',
	'3 onions',
	'chicken thighs',
])('%s is used up', (line) => {
	expect(leavesSome(line)).toBe(false)
})
