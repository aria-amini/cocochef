import { expect, test } from 'vite-plus/test'

import { byRecipe } from './use-grocery-list'

const line = (text: string, minute: number, ...titles: string[]) => ({
	text,
	createdAt: new Date(2026, 0, 1, 0, minute),
	recipes: titles.map((title) => ({ id: title, title, made: true })),
})

test('food two recipes take is a group of its own, ahead of each recipe', () => {
	const groups = byRecipe([
		line('milk', 0),
		line('shrimp', 1, 'scampi'),
		line('garlic', 2, 'scampi', 'chili'),
		line('beans', 3, 'chili'),
	])

	expect(
		groups.map(({ label, items }) => [label, items.map(({ text }) => text)]),
	).toEqual([
		['shared', ['garlic']],
		['scampi', ['shrimp']],
		['chili', ['beans']],
		['no recipe', ['milk']],
	])
})
