import { describe, expect, test } from 'vite-plus/test'

import {
	amountApart,
	buyingAmount,
	setShoppingUnit,
	shoppingUnitsFor,
	stepShopping,
} from './amounts'

describe('shopping amounts', () => {
	test('steps whole things by one, never below one', () => {
		expect(stepShopping('2 limes', -1)).toBe('1 limes')
		expect(stepShopping('1 limes', -1)).toBe('1 limes')
		expect(stepShopping('milk', 1)).toBe('1 milk')
	})

	test('steps a weight by half a pound or fifty grams', () => {
		expect(stepShopping('2 lb chicken thighs', 1)).toBe('2 ½ lb chicken thighs')
		expect(stepShopping('500 g beef', -1)).toBe('450 g beef')
	})

	test('converts between weights, and starts over between kinds', () => {
		expect(setShoppingUnit('2 lb chicken thighs', 'g')).toBe(
			'900 g chicken thighs',
		)
		expect(setShoppingUnit('2 lb chicken thighs', 'pack')).toBe(
			'1 pack chicken thighs',
		)
		expect(setShoppingUnit('3 limes', 'each')).toBe('3 limes')
		expect(setShoppingUnit('2 lb limes', 'each')).toBe('1 limes')
	})

	test('turns a recipe measure into a way to buy it', () => {
		expect(stepShopping('2 tbsp butter', 1)).toBe('1 pack butter')
	})

	test('says how far an amount is from what was asked, in its unit', () => {
		expect(amountApart('4 limes', '3 limes')).toEqual({ more: true, by: '1' })
		expect(amountApart('1 ½ lb short ribs', '2 lb short ribs')).toEqual({
			more: false,
			by: '½ lb',
		})
		expect(amountApart('3 jars cumin', '1 jar cumin')).toEqual({
			more: true,
			by: '2 jars',
		})
		expect(amountApart('2 lb short ribs', '2 lb short ribs')).toBeUndefined()
		expect(amountApart('900 g beef', '2 lb beef')).toBeUndefined()
	})

	test('offers what each food is sold in', () => {
		expect(shoppingUnitsFor('eggs')).toEqual(['dozen', 'each'])
		expect(shoppingUnitsFor('2 limes')[0]).toBe('each')
		expect(shoppingUnitsFor('garlic')).toEqual(['head'])
		// Counted food in a can is bought by the can.
		expect(shoppingUnitsFor('chickpeas')).toContain('can')
		expect(shoppingUnitsFor('chickpeas')).not.toContain('each')
	})
})

describe('buying amount', () => {
	test('buys a food counted in the kitchen as the food alone', () => {
		expect(buyingAmount('3 leaves basil').name).toBe('basil')
		expect(buyingAmount('10 sprigs of thyme').name).toBe('thyme')
		expect(buyingAmount('2 stalks celery').name).toBe('celery')
	})

	test('turns a recipe measure into what a shop sells', () => {
		expect(buyingAmount('1/3 teaspoon ground cumin')).toEqual({
			name: 'cumin',
			amount: '1 jar',
		})
		expect(buyingAmount('2 tablespoons soy sauce')).toEqual({
			name: 'soy sauce',
			amount: '1 bottle',
		})
		expect(buyingAmount('3 cloves garlic, minced')).toEqual({
			name: 'garlic',
			amount: '1 head',
		})
	})

	// Named after another food, each is its own: butter beans were a pack of
	// butter.
	test('buys a food named after another as itself', () => {
		expect(buyingAmount('1 Can Butter Beans')).toEqual({
			name: 'Butter Beans',
			amount: '1 can',
		})
		expect(buyingAmount('2 tbsp almond butter')).toEqual({
			name: 'almond butter',
			amount: '1 jar',
		})
		expect(buyingAmount('1 cup bread crumbs')).toEqual({
			name: 'breadcrumbs',
			amount: '1 bag',
		})
		expect(buyingAmount('2 tbsp peanut oil')).toEqual({
			name: 'peanut oil',
			amount: '1 bottle',
		})
	})

	test('reads past a measure that ends in a comma', () => {
		expect(
			buyingAmount('1½ tablespoons, plus 1 cup (5 ounces/142 grams) cornmeal'),
		).toEqual({ name: 'cornmeal', amount: '1 bag' })
	})

	test('keeps what fresh food needs, by weight or by count', () => {
		expect(buyingAmount('2 lb short ribs')).toEqual({
			name: 'short ribs',
			amount: '2 lb',
		})
		expect(buyingAmount('3 onions, diced')).toEqual({
			name: 'onions',
			amount: '3',
		})
	})
})
