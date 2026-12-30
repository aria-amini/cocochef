import { dinners } from '@cocochef/shared/discover/ideas'
import { toRestock } from '@cocochef/shared/groceries/restock'
import { describe, expect, test } from 'vite-plus/test'

const isDinner = (title: string, proteins: string[], forms: string[] = []) =>
	dinners([
		{
			recipeId: title,
			title,
			imageUrl: 'photo.jpg',
			siteName: 'Example',
			saved: false,
			draft: false,
			ingredientMatches: [],
			tags: { cuisines: [], flavors: [], proteins, forms },
		},
	]).length === 1

describe('dinners', () => {
	test('a dish with a sauce is dinner, a sauce is not', () => {
		expect(isDinner('Chicken with Peanut Sauce', ['chicken'])).toBe(true)
		expect(isDinner('Meatballs in Tomato Sauce', ['beef'])).toBe(true)
		expect(isDinner('Slow-Cooked Beef Sauce', ['beef'])).toBe(false)
	})

	test('rolls with a filling are dinner, bread rolls are not', () => {
		expect(isDinner('Beef Cabbage Rolls', ['beef'])).toBe(true)
		expect(isDinner('Bacon Dinner Rolls', ['pork'])).toBe(false)
	})

	test('bacon alone does not make a salad dinner, a cut of pork does', () => {
		expect(isDinner('Spinach Salad', ['pork', 'bacon'], ['salad'])).toBe(false)
		expect(isDinner('Pork Salad', ['pork'], ['salad'])).toBe(true)
		expect(isDinner('Roast Pork', ['pork', 'bacon', 'pork chops'])).toBe(true)
	})
})

test('food both low and past its days is offered to the list once', () => {
	const names = toRestock([
		{ name: 'eggs', brand: null, level: 'low', expired: true },
	]).map((food) => food.name)

	expect(names).toContain('eggs')
	expect(new Set(names).size).toBe(names.length)
})
