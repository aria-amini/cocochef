import { expect, test } from 'vite-plus/test'

import { clearAllWords, lineWords, listTitle } from './line-words'

const recipe = (id: string, title: string) => ({ id, title, made: true })

test('a line is its plain name and amount, with the rest under it', () => {
	expect(
		lineWords(
			{
				text: '6 carrots finely chopped',
				brand: null,
				recipes: [recipe('1', 'Lentil Soup')],
			},
			true,
		),
	).toEqual({
		name: 'carrots',
		amount: '6',
		detail: 'carrots finely chopped · for lentil soup',
	})
})

test('which dish it is for is said only when asked, and counted past one', () => {
	const line = {
		text: 'milk',
		brand: 'Oatly',
		recipes: [recipe('1', 'Pancakes'), recipe('2', 'Custard')],
	}

	expect(lineWords(line, false).detail).toBe('Oatly')
	expect(lineWords(line, true).detail).toBe('Oatly · for 2 dishes')
})

test('the list is named for what is left of it', () => {
	expect(listTitle(3, 1)).toBe('3 to buy')
	expect(listTitle(0, 2)).toBe('all in the cart')
	expect(listTitle(0, 0)).toBe('nothing to buy')
	expect(clearAllWords(1, 0)).toBe('the one item on it comes off.')
	expect(clearAllWords(4, 1)).toContain('won’t go in your pantry')
})
