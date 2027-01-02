import { describe, expect, test } from 'vite-plus/test'

import { typedBreak } from './typed-break'

describe('a break that turns up in the text', () => {
	test('is found where the caret left it', () => {
		expect(typedBreak('add pasta', 'add\n pasta', 4)).toEqual({
			text: 'add pasta',
			at: 3,
		})
	})

	test('comes with the word the keyboard was still finishing', () => {
		expect(typedBreak('2 tbsp mis', '2 tbsp miso\n', 12)).toEqual({
			text: '2 tbsp miso',
			at: 11,
		})
	})

	test('is found before the caret is said to have moved', () => {
		const found = { text: 'add pasta', at: 9 }

		expect(typedBreak('add pasta', 'add pasta\n', 9)).toEqual(found)
		expect(typedBreak('add pasta', 'add pasta\n', 0)).toEqual(found)
	})

	test('is not one that was there, or several pasted at once', () => {
		expect(typedBreak('a\nb', 'a\nbc', 4)).toBeUndefined()
		expect(typedBreak('', 'a\nb\n', 4)).toBeUndefined()
		expect(typedBreak('', 'For sauce:\n2 eggs', 17)).toBeUndefined()
	})
})
