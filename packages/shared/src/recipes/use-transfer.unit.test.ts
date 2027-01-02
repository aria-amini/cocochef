import { expect, test, vi } from 'vite-plus/test'

import { transferFilename } from './use-transfer'

vi.mock('@/lib/recipes/server', () => ({}))

test('names the file after the recipe', () => {
	expect(transferFilename('Crème fraîche & pasta!')).toBe(
		'creme-fraiche-pasta.json',
	)
	expect(transferFilename()).toBe('cocochef-recipes.json')
})
