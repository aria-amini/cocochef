import { expectScreenshot } from '@aamini/config/vitest/browser'
import { renderRoute } from '@tests/support/render/route'
import { describe, expect, test, vi } from 'vite-plus/test'
import type { RenderResult } from 'vitest-browser-react'

vi.mock('@/lib/recipes/server', () => ({
	deleteRecipes: () => Promise.resolve({ removed: 0 }),
	removeSavedRecipe: () => Promise.resolve(null),
	saveRecipe: () => Promise.resolve(null),
	listShelf: () =>
		Promise.resolve({ recipes: [], signedIn: true, inProgress: [] }),
	getRecipe: () => Promise.resolve(null),
	createRecipe: vi.fn(),
	updateRecipe: vi.fn(),
	deleteRecipe: vi.fn(),
}))

vi.mock('@/lib/discover/server', () => ({
	dinnerRows: async () => ({ uses: null, quick: [], popular: [] }),
	dinnersUsing: async () => [],
	moreDinners: async () => ({ dishes: [], next: null }),
	searchRecipes: () => Promise.resolve({ results: [] }),
	popularRecipes: () => Promise.resolve({ results: [] }),
}))

const member = {
	user: { id: 'user-1', name: 'Ada Lovelace', email: 'ada@example.com' },
	session: { id: 'session-1', token: 'token' },
}

// The page keeps its box but none of its pixels, so the shell is captured
// around an empty page. Pages own their own baselines.
async function emptyPage(screen: RenderResult) {
	const main = screen.getByRole('main')

	await expect.element(main).toBeVisible()
	main.element().style.visibility = 'hidden'
}

// The top bar on desktop; the tab bar on a phone.
describe('app shell, captured', () => {
	test('on the recipes shelf', async () => {
		const { screen } = await renderRoute({ path: '/recipes', session: member })

		await emptyPage(screen)
		await expectScreenshot(screen.container, 'shell')
	})
})
