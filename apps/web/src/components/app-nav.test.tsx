import { setMockSessionPending } from '@tests/support/mocks/browser'
import { renderRoute } from '@tests/support/render/route'
import { desktopOnly, isPhone, phoneOnly } from '@tests/support/viewport'
import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import { page } from 'vitest/browser'

vi.mock('@/lib/recipes/server', () => ({
	deleteRecipes: () => Promise.resolve({ removed: 0 }),
	removeSavedRecipe: () => Promise.resolve(null),
	saveRecipe: () => Promise.resolve(null),
	listShelf: () =>
		Promise.resolve({ recipes: [], signedIn: true, inProgress: [] }),
	getRecipe: vi.fn(),
	createRecipe: vi.fn(),
	updateRecipe: vi.fn(),
	deleteRecipe: vi.fn(),
}))

vi.mock('@/lib/home/server', () => ({
	homeNow: async () =>
		(await import('@tests/support/fixtures/home-now')).idleHome,
}))

vi.mock('@/lib/discover/server', () => ({
	dinnerRows: async () => ({ uses: null, quick: [], popular: [] }),
	dinnersUsing: async () => [],
	moreDinners: async () => ({ dishes: [], next: null }),
	popularRecipes: async () => ({ results: [] }),
	searchRecipes: async () => ({ results: [] }),
}))

vi.mock('@/lib/pantry/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/pantry/server')>()),
	listPantry: async () => [],
}))

const groceryWaiting = vi.hoisted(() => ({ count: 0 }))

vi.mock('@/lib/groceries/server', () => ({
	getMyGroceryShare: async () => null,
	shareGroceries: vi.fn(),
	stopSharingGroceries: vi.fn(),
	readGroceriesAt: async () => null,
	setGroceryBrand: vi.fn(),
	recipeLinesGoing: async () => 0,
	listGroceries: async () => [],
	countWaitingGroceries: async () => groceryWaiting.count,
	addGroceries: vi.fn(),
	setGroceryChecked: vi.fn(),
	joinGrocery: vi.fn(),
	renameGrocery: vi.fn(),
	deleteGrocery: vi.fn(),
	clearCheckedGroceries: vi.fn(),
	clearGroceries: vi.fn(),
	restoreCart: vi.fn(),
	leaveGrocery: vi.fn(),
}))

const member = {
	user: { id: 'user-1', name: 'Ada Lovelace', email: 'ada@example.com' },
	session: { id: 'session-1', token: 'token' },
}

// The tab bar below the md breakpoint, the top bar above it.
describe('app nav', () => {
	beforeEach(() => {
		groceryWaiting.count = 0
	})

	test('links every destination and opens home from the root', async () => {
		const { screen, router } = await renderRoute({ path: '/', session: member })

		const nav = screen.getByRole('navigation', { name: 'Primary' })
		await expect
			.element(nav.getByRole('link', { name: 'home' }))
			.toHaveAttribute('aria-current', 'page')
		await expect
			.element(nav.getByRole('link', { name: 'groceries' }))
			.toHaveAttribute('href', '/groceries')
		await expect
			.element(nav.getByRole('link', { name: 'pantry' }))
			.toHaveAttribute('href', '/pantry')
		expect(router.state.location.pathname).toBe('/')
		expect(
			nav
				.getByRole('link')
				.elements()
				.map((link) => link.textContent),
		).toEqual(['home', 'recipes', 'groceries', 'pantry'])
	})

	test('opens the pantry from navigation', async () => {
		const { screen, router } = await renderRoute({
			path: '/recipes',
			session: member,
		})

		await screen
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'pantry' })
			.click()
		await expect
			.element(screen.getByRole('heading', { name: 'pantry', level: 1 }))
			.toBeInTheDocument()
		expect(router.state.location.pathname).toBe('/pantry')
	})

	test('says how much is left to buy on the groceries tab', async () => {
		groceryWaiting.count = 3
		const { screen } = await renderRoute({ path: '/recipes', session: member })

		const groceries = screen
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: /groceries/ })

		// Said to a screen reader; on screen, the tab stays quiet.
		await expect.element(groceries).toHaveAccessibleName('groceries (3 to buy)')
	})

	test('shows no count when nothing is left to buy', async () => {
		const { screen } = await renderRoute({ path: '/recipes', session: member })

		const groceries = screen
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: /groceries/ })

		await expect.element(groceries).toBeVisible()
		await expect.element(groceries).toHaveAccessibleName('groceries')
	})

	test('puts settings and sign out in the account menu', async () => {
		const { screen } = await renderRoute({ path: '/recipes', session: member })

		await screen.getByRole('button', { name: 'Account' }).click()

		await expect.element(page.getByText('ada@example.com')).toBeVisible()
		await expect
			.element(page.getByRole('menuitem', { name: 'settings' }))
			.toHaveAttribute('href', '/settings')
		await expect
			.element(page.getByRole('menuitem', { name: 'sign out' }))
			.toBeVisible()
	})

	test('puts navigation in the thumb zone on phones and a bar on top on desktop', async () => {
		const { screen } = await renderRoute({
			path: '/recipes',
			session: member,
		})

		const nav = screen.getByRole('navigation', { name: 'Primary' })

		await expect.element(nav).toBeVisible()
		// The account is a rare visit: an icon at the top, not a tab.
		await expect
			.element(screen.getByRole('button', { name: 'Account' }))
			.toBeVisible()
		await expect
			.element(nav.getByRole('button', { name: 'Account' }))
			.not.toBeInTheDocument()

		if (isPhone()) {
			expect(getComputedStyle(nav.element()).position).toBe('fixed')
			expect(nav.element().getBoundingClientRect().bottom).toBe(
				window.innerHeight,
			)
		} else {
			const bar = nav.element().closest('header')

			if (!bar) throw new Error('missing top bar')

			expect(getComputedStyle(bar).position).toBe('fixed')
			expect(bar.getBoundingClientRect().top).toBe(0)
		}
	})

	desktopOnly('opens the search from the bar on any page', async () => {
		const { screen, router } = await renderRoute({
			path: '/pantry',
			session: member,
		})

		await screen.getByRole('link', { name: 'search any recipe' }).click()
		await expect
			.element(page.getByRole('combobox', { name: 'find a recipe' }))
			.toHaveFocus()
		expect(router.state.location.pathname).toBe('/')
	})

	// The top bar is for a pointer; the tab bar is for thumbs.
	phoneOnly('keeps thumb targets at least 44px tall', async () => {
		const { screen } = await renderRoute({
			path: '/recipes',
			session: member,
		})

		const nav = screen.getByRole('navigation', { name: 'Primary' })

		await expect.element(nav).toBeVisible()

		const targets = [
			...nav.getByRole('link').elements(),
			screen.getByRole('button', { name: 'Account' }).element(),
		]

		for (const target of targets)
			expect(target.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
	})

	phoneOnly(
		'leaves the tab bar off screens that pin their own actions',
		async () => {
			const { screen } = await renderRoute({
				path: '/recipes/new',
				session: member,
			})

			await expect
				.element(screen.getByRole('navigation', { name: 'Primary' }))
				.not.toBeInTheDocument()
		},
	)

	phoneOnly('steps aside while a text field has focus', async () => {
		const { screen } = await renderRoute({ path: '/recipes', session: member })
		const nav = screen.getByRole('navigation', { name: 'Primary' })

		await expect.element(nav).toBeVisible()

		// Any text field counts, wherever it is on the page.
		const field = document.createElement('input')
		document.body.append(field)
		field.focus()
		// Hidden elements drop out of the role tree.
		await expect.element(nav).not.toBeInTheDocument()
		field.remove()
	})

	test('shows the account photo in its menu, not in the bar', async () => {
		const photo = '/sprites/pantry/apple.png'

		const { screen } = await renderRoute({
			path: '/recipes',
			session: { ...member, user: { ...member.user, image: photo } },
		})

		const button = screen.getByRole('button', { name: 'Account' })

		await expect.element(button).toBeVisible()
		// A photo's colors may clash with the bar's blue.
		expect(button.element().querySelector('img')).toBeNull()
		await button.click()
		await expect
			.poll(() =>
				page
					.getByRole('menu')
					.element()
					.querySelector('img')
					?.getAttribute('src'),
			)
			.toBe(photo)
	})

	test('holds the account spot while the session loads, with no label', async () => {
		const pending = await renderRoute({
			path: '/recipes',
			session: member,
			setup: () => setMockSessionPending(),
		})

		await expect
			.element(pending.screen.getByRole('navigation', { name: 'Primary' }))
			.toBeVisible()
		await expect
			.element(pending.screen.getByRole('button', { name: 'Account' }))
			.not.toBeInTheDocument()
		await expect
			.element(pending.screen.getByRole('link', { name: 'sign in' }))
			.not.toBeInTheDocument()

		const spot = [
			...pending.screen.container.querySelectorAll('div[aria-hidden] > svg'),
		].find((icon) => icon.checkVisibility())?.parentElement

		if (!spot) throw new Error('missing placeholder')

		const held = spot.getBoundingClientRect().toJSON()

		const { screen } = await renderRoute({ path: '/recipes', session: member })
		const button = screen.getByRole('button', { name: 'Account' })

		await expect.element(button).toBeVisible()
		// The same place as the button that replaces it, so nothing shifts.
		expect(button.element().getBoundingClientRect().toJSON()).toEqual(held)
	})

	test('offers sign in when signed out', async () => {
		const { screen } = await renderRoute({ path: '/recipes' })

		await expect
			.element(screen.getByRole('link', { name: 'sign in' }))
			.toHaveAttribute('href', '/auth/login')
	})
})
