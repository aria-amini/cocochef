import { renderRoute } from '@tests/support/render/route'
import {
	expectIsolatedScreenshot,
	expectPageScreenshot,
	expectPendingScreenshot,
} from '@tests/support/screenshot'
import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vitest/browser'

import type { listCooked } from '@/lib/cooking/server'
import type { listShelf } from '@/lib/recipes/server'

type Recipe = Awaited<ReturnType<typeof listShelf>>['recipes'][number]

type ShelfState = {
	recipes: Recipe[]
	signedIn: boolean
	// Who the shelf says is asking; null leaves it to the browser's session.
	viewerId: string | null
	// The shelf never arrives, so the page stays on its skeleton.
	hang: boolean
	// What the kitchen has of each recipe, read after the shelf.
	readiness: Record<string, { home: number; listed: number; total: number }>
	// The last meals cooked.
	cooked: Awaited<ReturnType<typeof listCooked>>
	cookedFails?: boolean
	// The next read of the shelf waits for this.
	read?: Promise<void> | undefined
}

const shelfState = vi.hoisted<ShelfState>(() => ({
	recipes: [],
	signedIn: true,
	viewerId: null,
	hang: false,
	readiness: {},
	cooked: [],
}))

const discovery = vi.hoisted(() => ({
	import: vi.fn(),
}))

const saves = vi.hoisted(() => ({
	remove: vi.fn(),
	save: vi.fn(),
}))

vi.mock('@/lib/home/server', () => ({
	homeNow: async () =>
		(await import('@tests/support/fixtures/home-now')).idleHome,
}))

vi.mock('@/lib/cooking/server', async (importOriginal) => ({
	...(await importOriginal<object>()),
	listCooked: async () => {
		if (shelfState.cookedFails) throw new Error('unavailable')

		return shelfState.cooked
	},
	listInProgress: async () => [],
}))

vi.mock('@/lib/import/server', () => ({
	importRecipe: discovery.import,
	peekRecipes: () => Promise.resolve([]),
}))

vi.mock('@/lib/recipes/server', () => ({
	removeSavedRecipe: saves.remove,
	saveRecipe: saves.save,
	listShelf: async () => {
		if (shelfState.hang) return new Promise(() => {})

		// As the server has it when the read starts, however long it takes.
		const recipes = shelfState.recipes

		await shelfState.read

		return {
			recipes,
			signedIn: shelfState.signedIn,
			viewerId: shelfState.viewerId,
			inProgress: [],
		}
	},
	listShelfReadiness: async () => shelfState.readiness,
	getRecipe: ({ data }: { data: { id: string } }) => {
		const recipe = shelfState.recipes.find((recipe) => recipe.id === data.id)

		return Promise.resolve(
			recipe ? { ...recipe, ingredients: [], steps: [] } : null,
		)
	},
	createRecipe: () => Promise.resolve(),
	deleteRecipe: () => Promise.resolve(),
	updateRecipe: () => Promise.resolve(),
}))

const testSession = {
	user: { id: 'user-1', name: 'Test User', email: 'test@example.com' },
	session: { id: 'session-1', token: 'token' },
}

const misoButterPasta: Recipe = {
	id: 'recipe-1',
	userId: 'user-1',
	visibility: null,
	title: 'miso butter pasta',
	imageUrl: null,
	sourceUrl: null,
	links: [],
	sourceNotes: null,
	servings: null,
	totalMinutes: null,
	prepMinutes: null,
	ratingValue: null,
	ratingCount: null,
	commentCount: null,
	notes: null,
	createdAt: new Date(),
	finalizedAt: new Date(),
	forkedFromId: null,
	savedAt: new Date(),
}

const dal: Recipe = {
	id: 'recipe-2',
	userId: 'user-1',
	visibility: null,
	title: 'dal',
	imageUrl: null,
	sourceUrl: null,
	links: [],
	sourceNotes: null,
	servings: null,
	totalMinutes: null,
	prepMinutes: null,
	ratingValue: null,
	ratingCount: null,
	commentCount: null,
	notes: null,
	createdAt: new Date(),
	finalizedAt: new Date(),
	forkedFromId: null,
	savedAt: new Date(),
}

describe('recipes shelf', () => {
	beforeEach(() => {
		shelfState.recipes = []
		shelfState.signedIn = true
		shelfState.viewerId = null
		shelfState.hang = false
		shelfState.read = undefined
		shelfState.readiness = {}
		shelfState.cooked = []
		shelfState.cookedFails = false
		saves.remove.mockReset().mockResolvedValue(null)
		saves.save.mockReset().mockResolvedValue(null)
		discovery.import
			.mockReset()
			.mockRejectedValue(new Error('Import failed. Please retry.'))
	})

	test('keeps saved recipes and your own apart, opening on the saved', async () => {
		shelfState.recipes = [
			{ ...misoButterPasta, visibility: 'public' },
			{ ...dal, id: 'shared', title: 'shared soup', userId: null },
		]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await expect.element(screen.getByText('shared soup')).toBeVisible()
		await expect
			.element(screen.getByText('miso butter pasta'))
			.not.toBeInTheDocument()

		await screen.getByRole('button', { name: 'made by you' }).click()
		await expect.element(screen.getByText('miso butter pasta')).toBeVisible()
		await expect
			.element(screen.getByText('shared soup'))
			.not.toBeInTheDocument()
	})

	test('files your own recipes as yours before the browser reads the session', async () => {
		shelfState.viewerId = 'user-1'
		shelfState.recipes = [
			misoButterPasta,
			{ ...dal, id: 'shared', title: 'shared soup', userId: null },
		]

		// The browser has no session yet; the shelf already says who asked.
		const { screen } = await renderRoute({ path: '/recipes' })

		await expect.element(screen.getByText('shared soup')).toBeVisible()
		await expect
			.element(screen.getByText('miso butter pasta'))
			.not.toBeInTheDocument()
		await screen.getByRole('button', { name: 'made by you' }).click()
		await expect.element(screen.getByText('miso butter pasta')).toBeVisible()
	})

	test('says when what was cooked could not be read, and tries again', async () => {
		shelfState.cookedFails = true

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'cooked', exact: true }).click()
		const again = screen.getByRole('button', { name: 'try again' })
		await expect.element(again).toBeVisible()

		shelfState.cookedFails = false
		await again.click()
		await expect
			.element(screen.getByText('recipes you finish cooking show here'))
			.toBeVisible()
	})

	test('shows what was cooked lately, and when', async () => {
		const yesterday = new Date()

		yesterday.setDate(yesterday.getDate() - 1)
		shelfState.cooked = [
			{
				id: 'cooked-1',
				recipeId: dal.id,
				title: 'dal',
				imageUrl: null,
				sourceUrl: null,
				siteName: undefined,
				cookedAt: yesterday,
			},
		]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'cooked', exact: true }).click()
		await expect
			.element(screen.getByRole('link', { name: 'dal yesterday' }))
			.toHaveAttribute('href', '/recipes/recipe-2')
	})

	test('opens a blank recipe from the add button on an empty shelf', async () => {
		const { screen, router } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		const yours = screen.getByRole('region', { name: 'your recipes' })
		await yours.getByRole('link', { name: 'add a recipe' }).click()
		await expect.poll(() => router.state.location.pathname).toBe('/recipes/new')
	})

	test('sends a visitor to sign in, then back to the shelf', async () => {
		shelfState.signedIn = false

		const { router } = await renderRoute({ path: '/recipes' })

		expect(router.state.location.pathname).toBe('/auth/login')
		expect(router.state.location.search).toEqual({ redirect: '/recipes' })
	})

	test('takes a saved recipe off its tile, with undo', async () => {
		shelfState.recipes = [
			misoButterPasta,
			{ ...dal, id: 'shared', title: 'shared soup', userId: null },
		]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		// Your own recipes carry no chip; only saved ones do.
		await screen.getByRole('button', { name: 'made by you' }).click()
		await expect.element(screen.getByText('miso butter pasta')).toBeVisible()
		await expect
			.element(screen.getByRole('button', { name: /^unsave / }))
			.not.toBeInTheDocument()
		await screen.getByRole('button', { name: 'saved', exact: true }).click()
		await expect
			.element(screen.getByRole('button', { name: 'unsave shared soup' }))
			.toBeVisible()

		// The server is slow to answer, and the tile doesn't wait for it.
		let answer = () => {}

		saves.remove.mockImplementation(
			() =>
				new Promise((resolve) => {
					answer = () => resolve(null)
				}),
		)
		await screen.getByRole('button', { name: 'unsave shared soup' }).click()
		await expect
			.poll(() => saves.remove)
			.toHaveBeenCalledWith({ data: { id: 'shared' } })
		await expect
			.element(screen.getByText('shared soup'))
			.not.toBeInTheDocument()

		shelfState.recipes = [misoButterPasta]
		answer()
		await expect
			.element(screen.getByText('taken off your recipes'))
			.toBeVisible()

		await screen.getByRole('button', { name: 'undo' }).click()
		await expect
			.poll(() => saves.save)
			.toHaveBeenCalledWith({ data: { id: 'shared' } })
	})

	test('stays on saved recipes as the last one is taken off', async () => {
		shelfState.recipes = [
			misoButterPasta,
			{ ...dal, id: 'shared', title: 'shared soup', userId: null },
		]
		saves.remove.mockReturnValue(new Promise(() => {}))

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'unsave shared soup' }).click()
		await expect
			.element(screen.getByText('shared soup'))
			.not.toBeInTheDocument()
		await expect
			.element(screen.getByText('recipes you save show here'))
			.toBeVisible()
		await expect
			.element(screen.getByText('miso butter pasta'))
			.not.toBeInTheDocument()
	})

	test('imports a link from a blank recipe, leaving no blank page behind', async () => {
		discovery.import.mockResolvedValue({ id: dal.id, title: 'dal' })
		shelfState.recipes = [dal]

		const { screen, router } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('link', { name: 'add a recipe' }).click()
		await screen.getByRole('button', { name: 'import from a link' }).click()
		const field = screen.getByRole('textbox', { name: 'recipe link' })

		await expect.element(field).toHaveFocus()

		await field.fill('not a link')
		await screen.getByRole('button', { name: 'import', exact: true }).click()
		await expect
			.element(
				screen.getByText('that doesn’t look like a link', { exact: false }),
			)
			.toBeVisible()
		expect(discovery.import).not.toHaveBeenCalled()

		// Links copied without their https:// still work.
		await field.fill('example.com/dal')
		await userEvent.keyboard('{Enter}')
		await expect
			.poll(() => router.state.location.pathname)
			.toBe('/recipes/recipe-2')
		expect(discovery.import).toHaveBeenCalledWith({
			data: { url: 'https://example.com/dal', keep: true },
		})

		// The import took the blank recipe's place, so back is the shelf.
		router.history.back()
		await expect.poll(() => router.state.location.pathname).toBe('/recipes')
	})

	test('puts the title beside a recipe photo, not over it', async () => {
		shelfState.recipes = [{ ...dal, imageUrl: '/sprites/pantry/apple.png' }]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		const card = screen.getByRole('link', { name: 'dal' })
		const photo = card.element().querySelector('img')
		const title = card.element().querySelector('h3')

		if (!photo || !title) throw new Error('card is missing its photo or title')
		await expect.element(screen.getByText('dal')).toBeVisible()
		expect(photo.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			title.getBoundingClientRect().top + 1,
		)
	})

	test('says how much of each recipe is still to buy', async () => {
		shelfState.recipes = [
			{ ...dal, imageUrl: '/sprites/pantry/apple.png' },
			{ ...misoButterPasta, id: 'scampi', title: 'shrimp scampi' },
			{ ...misoButterPasta, id: 'toast', title: 'toast' },
			{ ...misoButterPasta, id: 'plain', title: 'plain rice' },
		]
		shelfState.readiness = {
			[dal.id]: { home: 7, listed: 0, total: 8 },
			scampi: { home: 6, listed: 4, total: 10 },
			toast: { home: 2, listed: 0, total: 2 },
		}

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await expect
			.element(screen.getByRole('link', { name: 'dal 1 to buy' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('link', { name: 'shrimp scampi 4 to buy' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('link', { name: 'toast all home' }))
			.toBeVisible()
		// A recipe the kitchen knows nothing of says nothing.
		await expect
			.element(screen.getByRole('link', { name: 'plain rice', exact: true }))
			.toBeVisible()
	})

	test('keeps drafts apart, saying how far each has got', async () => {
		shelfState.recipes = [
			{ ...dal, finalizedAt: null, written: { ingredients: 3, steps: 0 } },
			misoButterPasta,
		]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		const drafts = screen.getByRole('list', { name: 'drafts' })

		await expect
			.element(drafts.getByRole('link', { name: /dal/ }))
			.toHaveTextContent('daldraft · 3 ingredients · no steps yet')
		await expect
			.element(screen.getByRole('link', { name: 'miso butter pasta' }))
			.toBeVisible()
		// Not among the finished ones as well.
		expect(screen.getByRole('link', { name: /dal/ }).elements()).toHaveLength(1)
		await expectIsolatedScreenshot(drafts, 'shelf-drafts')
	})

	// Full-height captures of the shelf page alone. The app shell around it has
	// its own baselines.
	test('captures the empty shelf', async () => {
		// The command glyph comes from whichever system font has it, so only the
		// ctrl hint can be compared across machines. The hint test asserts the Mac
		// text instead.
		vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Linux x86_64')

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await expect
			.element(screen.getByRole('link', { name: 'add a recipe' }))
			.toBeVisible()
		await expectPageScreenshot(screen.container, 'shelf-empty', {
			fullHeight: true,
		})
	})

	test('captures your own recipes with a draft', async () => {
		// The command glyph comes from whichever system font has it, so only the
		// ctrl hint can be compared across machines. The hint test asserts the Mac
		// text instead.
		vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Linux x86_64')
		shelfState.recipes = [
			{ ...dal, finalizedAt: null },
			misoButterPasta,
			{ ...dal, id: 'shared', title: 'shared soup', userId: null },
		]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'made by you' }).click()
		await expect
			.element(screen.getByRole('link', { name: /dal/ }))
			.toBeVisible()
		await expectPageScreenshot(screen.container, 'shelf', { fullHeight: true })
	})

	test('draws a slow shelf as its grid of tiles', async () => {
		const { screen, router } = await renderRoute({
			path: '/recipes/new',
			session: testSession,
		})

		shelfState.hang = true
		void router.navigate({ to: '/recipes' })

		await expectPendingScreenshot(screen, 'shelf-pending')
	})
})
