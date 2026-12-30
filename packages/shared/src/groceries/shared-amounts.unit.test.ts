import { expect, test } from 'vite-plus/test'

import { buyingAmount, buyingForAll, enoughFor } from './amounts'

test.each([
	['1 bunch parsley', '1 tablespoon chopped parsley', '2 stems parsley'],
	['1 head garlic', '4 large garlic cloves, chopped', '3 garlic cloves'],
	['1 jar cumin', '1 tsp cumin', '2 tsp ground cumin'],
	['1 onion', '½ onion', '½ red onion'],
])('%s for "%s" is enough for "%s" too', (onList, wanted, more) => {
	expect(enoughFor(onList, [wanted], [more])).toBe(onList)
})

test.each([
	['1 bunch parsley', '1 cup parsley', '1 cup parsley', '2 bunches parsley'],
	['1 head garlic', '8 garlic cloves', '6 garlic cloves', '2 heads garlic'],
	['3 onions', '3 onions', '2 onions', '5 onions'],
	['1 lb shrimp', '1 lb shrimp', '2 lb shrimp', '3 lb shrimp'],
	['500 g shrimp', '500 g shrimp', '1 kg shrimp', '1500 g shrimp'],
])('%s for "%s" takes more for "%s"', (onList, wanted, more, next) => {
	expect(enoughFor(onList, [wanted], [more])).toBe(next)
})

test('an amount the cook changed is kept, with only the extra put on', () => {
	expect(enoughFor('4 onions', ['1 onion'], ['2 onions'])).toBe('6 onions')
	expect(
		enoughFor('3 bunches parsley', ['1 tbsp parsley'], ['1 tbsp parsley']),
	).toBe('3 bunches parsley')
})

test('a line typed by hand says nothing of what it is for', () => {
	expect(enoughFor('1 bunch parsley', [], ['1 tbsp parsley'])).toBeUndefined()
})

test('buys once for every recipe that asks', () => {
	expect(buyingForAll(['1 tbsp parsley', '¼ cup parsley'])).toBe('1 bunch')
	expect(buyingForAll(['1 cup parsley', '1 cup parsley'])).toBe('2 bunches')
})

test.each([
	[['3 eggs', '3 large eggs'], '1 dozen'],
	[['8 eggs', '6 eggs'], '2 dozen'],
	[['1 stick butter', '1 stick butter'], '1 pack'],
	[['1 cup chopped onion', '1 cup chopped onion'], '2'],
	[['¼ cup chopped onion', '½ onion'], '1'],
	[['1 kg shrimp', '100 g shrimp'], '1 ¼ kg'],
	[['0.51 kg shrimp', '500 g shrimp'], '1 ¼ kg'],
	// The same pound twice, not a little over.
	[['1 lb shrimp', '454 g shrimp'], '2 lb'],
	[['2 bunches fresh thyme', '1 sprig thyme'], '3 bunches'],
])('%j together take %s', (lines, amount) => {
	expect(buyingForAll(lines)?.trim()).toBe(amount)
})

test('fresh herbs come by the bunch, and dried by the jar', () => {
	expect(buyingAmount('10 sprigs fresh thyme').amount).toBe('1 bunch')
	expect(buyingAmount('2 bunches fresh thyme').amount).toBe('2 bunches')
	expect(buyingAmount('1 tsp dried thyme').amount).toBe('1 jar')
})

test.each([
	['2 dozen eggs', '2 dozen eggs'],
	['2 cans chicken broth', '2 cans chicken broth'],
	['8 cups chicken broth', '5 cans chicken broth'],
	['2 (8-oz) packages cream cheese', '2 packs cream cheese'],
	['3 (15-ounce) cans black beans, rinsed', '3 cans black beans'],
	['1 jar of salsa', '1 jar salsa'],
	['1 gallon milk', '1 gallon milk'],
	['juice of 2 limes', '2 limes'],
	['zest of 1 lemon', '1 lemon'],
	['1,000 g potatoes', '1000 g potatoes'],
	['2 cups flour, plus more for dusting', '1 bag flour'],
	['3 cloves garlic', '1 head garlic'],
])('"%s" is bought as "%s"', (line, bought) => {
	const { amount, name } = buyingAmount(line)

	expect(`${amount} ${name}`).toBe(bought)
})
