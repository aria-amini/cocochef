import { renderRoute } from '@tests/support/render/route'
import {
	expectIsolatedScreenshot,
	expectPageScreenshot,
	expectPendingScreenshot,
} from '@tests/support/screenshot'
import {
	beforeEach,
	describe,
	expect,
	onTestFinished,
	test,
	vi,
} from 'vite-plus/test'
import { userEvent } from 'vitest/browser'

import type { listCooked } from '@/lib/cooking/server'
import type { listShelf } from '@/lib/recipes/server'

type Recipe = Awaited<ReturnType<typeof listShelf>>['recipes'][number]

type ShelfState = {
	recipes: Recipe[]
	// Who the shelf says is asking; null leaves it to the browser's session.
	viewerId: string | null
	// The shelf never arrives, so the page stays on its skeleton.
	hang: boolean
	// The last meals cooked.
	cooked: Awaited<ReturnType<typeof listCooked>>
	cookedFails?: boolean
	// The next read of the shelf waits for this.
	read?: Promise<void> | undefined
}

const shelfState = vi.hoisted<ShelfState>(() => ({
	recipes: [],
	viewerId: null,
	hang: false,
	cooked: [],
}))

const discovery = vi.hoisted(() => ({
	import: vi.fn(),
}))

const saves = vi.hoisted(() => ({
	remove: vi.fn(),
	save: vi.fn(),
}))

const gallery = vi.hoisted<{
	publish: ReturnType<typeof vi.fn>
	// The gallery's name waits for this.
	named?: Promise<void> | undefined
}>(() => ({
	publish: vi.fn(),
}))

vi.mock('@/lib/sharing/server', async (importOriginal) => ({
	...(await importOriginal<object>()),
	openSharingProfile: async () => {
		await gallery.named

		return { handle: 'cook', displayName: 'Sam Lee' }
	},
	publishRecipes: gallery.publish,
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
			viewerId: shelfState.viewerId,
			inProgress: [],
		}
	},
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
		shelfState.viewerId = null
		shelfState.hang = false
		shelfState.read = undefined
		shelfState.cooked = []
		gallery.publish.mockReset().mockResolvedValue({ handle: 'cook' })
		shelfState.cookedFails = false
		saves.remove.mockReset().mockResolvedValue(null)
		saves.save.mockReset().mockResolvedValue(null)
		discovery.import
			.mockReset()
			.mockRejectedValue(new Error('Import failed. Please retry.'))
	})

	test('shows saved recipes and your own together, saying which are yours', async () => {
		// The shelf says who asked before the browser has a session.
		shelfState.viewerId = 'user-1'
		shelfState.recipes = [
			misoButterPasta,
			{ ...dal, id: 'shared', title: 'shared soup', userId: null },
		]

		const { screen } = await renderRoute({ path: '/recipes' })

		await expect
			.element(screen.getByRole('link', { name: 'miso butter pasta by you' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('link', { name: 'shared soup' }))
			.toBeVisible()
	})

	test('puts only recipes you made in your gallery, once you say so', async () => {
		shelfState.recipes = [
			misoButterPasta,
			{ ...dal, visibility: 'public' },
			{ ...dal, id: 'shared', title: 'shared soup', userId: null },
			{ ...dal, id: 'draft', title: 'half a soup', finalizedAt: null },
		]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'share recipes' }).click()

		const list = screen.getByRole('list', { name: 'recipes to share' })

		await expect
			.element(list.getByRole('checkbox', { name: 'dal' }))
			.toBeChecked()
		expect(list.getByRole('checkbox').elements()).toHaveLength(2)

		await list.getByRole('checkbox', { name: 'dal' }).click()
		await list.getByRole('checkbox', { name: 'miso butter pasta' }).click()
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.element(screen.getByText('make 1 public and 1 private?'))
			.toBeVisible()
		expect(gallery.publish).not.toHaveBeenCalled()
		await screen.getByRole('button', { name: 'save changes' }).click()
		await expect
			.poll(() => gallery.publish.mock.calls)
			.toEqual([[{ data: { publish: ['recipe-1'], unpublish: ['recipe-2'] } }]])
	})

	test('makes nothing public before saying whose name it is under', async () => {
		shelfState.recipes = [misoButterPasta]

		let answer = () => {}

		gallery.named = new Promise<void>((resolve) => (answer = resolve))
		onTestFinished(() => {
			gallery.named = undefined
		})

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'share recipes' }).click()
		await screen.getByRole('button', { name: 'select all' }).click()

		const confirm = screen.getByRole('button', { name: 'make 1 public' })

		await expect.element(confirm).toBeDisabled()
		answer()
		await expect.element(confirm).toBeEnabled()
		await expect.element(screen.getByText('Sam Lee')).toBeInTheDocument()
	})

	test('keeps a tick to share a recipe made public meanwhile', async () => {
		shelfState.recipes = [misoButterPasta]

		const { screen, router } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'share recipes' }).click()

		const tick = screen.getByRole('checkbox', { name: 'miso butter pasta' })

		await tick.click()
		shelfState.recipes = [{ ...misoButterPasta, visibility: 'public' }]
		await router.invalidate({ sync: true })
		await expect.element(tick).toBeChecked()
		// Nothing left to save.
		await expect
			.element(screen.getByRole('button', { name: 'done', exact: true }))
			.toBeVisible()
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
		// Only the date is held; timers still run.
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date(2026, 10, 12, 9))
		onTestFinished(() => {
			vi.useRealTimers()
		})

		shelfState.cooked = [
			{
				id: 'cooked-1',
				recipeId: dal.id,
				title: 'dal',
				imageUrl: null,
				sourceUrl: null,
				siteName: undefined,
				cookedAt: new Date(2026, 10, 11, 19),
			},
		]

		const { screen } = await renderRoute({
			path: '/recipes',
			session: testSession,
		})

		await screen.getByRole('button', { name: 'cooked', exact: true }).click()
		await expect
			.element(
				screen
					.getByRole('list', { name: 'cooked' })
					.getByRole('link', { name: /nov 11 wed.*dal/i }),
			)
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

	test('opens empty for a visitor, ready for a first recipe', async () => {
		shelfState.recipes = []

		const { router, screen } = await renderRoute({ path: '/recipes' })

		await expect
			.element(screen.getByRole('link', { name: 'add a recipe' }))
			.toBeVisible()
		expect(router.state.location.pathname).toBe('/recipes')
	})

	test('offers a guest no gallery to share to', async () => {
		const guest = { ...testSession.user, isAnonymous: true }

		const { screen } = await renderRoute({
			path: '/recipes',
			session: { ...testSession, user: guest },
		})

		await expect
			.element(screen.getByRole('heading', { name: 'your recipes' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('button', { name: 'share recipes' }))
			.not.toBeInTheDocument()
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
		await expect
			.element(screen.getByRole('button', { name: 'unsave shared soup' }))
			.toBeVisible()
		expect(
			screen.getByRole('button', { name: /^unsave / }).elements(),
		).toHaveLength(1)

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

		const card = screen.getByRole('link', { name: /^dal/ })
		const photo = card.element().querySelector('img')
		const title = card.element().querySelector('h3')

		if (!photo || !title) throw new Error('card is missing its photo or title')
		await expect.element(screen.getByText('dal')).toBeVisible()
		expect(photo.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			title.getBoundingClientRect().top + 1,
		)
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
			.element(screen.getByRole('link', { name: /miso butter pasta/ }))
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
