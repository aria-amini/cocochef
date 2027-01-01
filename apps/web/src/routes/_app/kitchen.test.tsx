import type { PantryItemInput } from '@cocochef/shared/pantry/model'
import { renderRoute } from '@tests/support/render/route'
import {
	expectIsolatedScreenshot,
	expectPageScreenshot,
	expectPendingScreenshot,
} from '@tests/support/screenshot'
import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import { page } from 'vitest/browser'

import type { pantryItems } from '@/db/schema'

// A pantry item as the page gets it, with what the server works out about
// how fresh it is.
type KnownItem = typeof pantryItems.$inferSelect & {
	spoils: boolean
	staple: boolean
	stale: boolean
	expired: boolean
	daysLeft: number
	boughtDaysAgo: number
}

// Signed out, the server keeps no pantry.
const state = vi.hoisted<{
	items: KnownItem[]
	signedOut?: boolean
	// The pantry never arrives, so the page stays on its skeleton.
	hang?: boolean
	// A level change waits for this before the server has it.
	held?: Promise<void> | undefined
}>(() => ({ items: [] }))

// What was deleted, so undo can put it back.
const gone = vi.hoisted<{ items: KnownItem[] }>(() => ({ items: [] }))

const bought = vi.hoisted(() => {
	const calls: { text: string }[][] = []
	const list: object[] = []

	return { calls, list }
})

vi.mock('@/lib/groceries/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/groceries/server')>()),
	listGroceries: () => Promise.resolve(state.signedOut ? null : bought.list),
	countWaitingGroceries: () => Promise.resolve(0),
	addGroceries: ({ data }: { data: { text: string }[] }) => {
		bought.calls.push(data)

		return Promise.resolve(data)
	},
	joinGrocery: vi.fn(),
	renameGrocery: vi.fn(() => Promise.resolve(null)),
	deleteGrocery: vi.fn(() => Promise.resolve(true)),
}))

// An empty grocery list offers dinners to shop for.
vi.mock('@/lib/discover/server', () => ({
	dinnerRows: async () => ({ uses: null, quick: [], popular: [] }),
	dinnersUsing: async () => [],
	moreDinners: async () => ({ dishes: [], next: null }),
	searchRecipes: vi.fn(),
	popularRecipes: vi.fn(),
}))

vi.mock('@/lib/pantry/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/pantry/server')>()),
	// Copies, as the server sends, so a change shows up after a reload.
	listPantry: () =>
		state.hang
			? new Promise(() => {})
			: Promise.resolve(
					state.signedOut ? null : state.items.map((entry) => ({ ...entry })),
				),
	createPantryItems: async ({ data }: { data: PantryItemInput[] }) =>
		data.map((input, index) => {
			const item = {
				...input,
				brand: input.brand ?? null,
				spoils: false,
				staple: true,
				stale: false,
				expired: false,
				daysLeft: 365,
				boughtDaysAgo: 0,
				id: `bulk-${state.items.length + index}`,
				userId: 'user-1',
				level: input.level ?? 'plenty',
				quantity: input.quantity ?? null,
				spriteKey: input.spriteKey ?? null,
				createdAt: new Date('2026-10-19T12:00:00Z'),
				confirmedAt: new Date('2026-10-19T12:00:00Z'),
				boughtAt: new Date('2026-10-19T12:00:00Z'),
				frozenAt: null,
			}

			state.items.push(item)

			return item
		}),
	setPantryItemLevel: async ({
		data,
	}: {
		data: { id: string; level: 'plenty' | 'low' | 'out' }
	}) => {
		await state.held

		const item = state.items.find((entry) => entry.id === data.id)

		if (item) Object.assign(item, { level: data.level, quantity: null })

		// Saying it's low is only said: the list is the cook's to fill.
		return item ?? null
	},
	setPantryItemCount: async ({
		data,
	}: {
		data: { id: string; count: number }
	}) => {
		const item = state.items.find((entry) => entry.id === data.id)

		if (item) item.quantity = data.count

		return { item, listed: false }
	},
	restockPantryItem: async ({
		data,
	}: {
		data: { id: string; added?: number }
	}) => {
		const item = state.items.find((entry) => entry.id === data.id)

		if (item)
			Object.assign(item, {
				boughtDaysAgo: 0,
				quantity:
					data.added === undefined ? null : (item.quantity ?? 0) + data.added,
			})

		return item
	},
	keepPantryItem: async ({ data }: { data: { id: string } }) => {
		const item = state.items.find((entry) => entry.id === data.id)

		if (item) Object.assign(item, { expired: false, daysLeft: 2 })

		return item
	},
	restorePantryItem: async ({ data }: { data: KnownItem }) => {
		state.items.push({ ...gone.items.find((entry) => entry.id === data.id)! })

		return data
	},
	deletePantryItem: async ({ data }: { data: { id: string } }) => {
		gone.items.push(...state.items.filter((entry) => entry.id === data.id))
		state.items = state.items.filter((entry) => entry.id !== data.id)

		return { id: data.id }
	},
}))

const session = {
	user: { id: 'user-1', name: 'Cook', email: 'cook@example.com' },
	session: { id: 'session-1', token: 'token' },
}

const item = (
	id: string,
	category: PantryItemInput['category'],
): KnownItem => ({
	id,
	userId: 'user-1',
	name: id,
	level: 'plenty',
	quantity: null,
	category,
	spriteKey: null,
	brand: null,
	createdAt: new Date('2026-10-19T12:00:00Z'),
	confirmedAt: new Date('2026-10-19T12:00:00Z'),
	boughtAt: new Date('2026-10-19T12:00:00Z'),
	frozenAt: null,
	spoils: false,
	staple: true,
	stale: false,
	expired: false,
	daysLeft: 1400,
	boughtDaysAgo: 30,
})

describe('pantry and groceries', () => {
	beforeEach(() => {
		state.items = [item('carrots', 'vegetables'), item('eggs', 'dairy')]
		state.signedOut = false
		state.hang = false
		state.held = undefined
		bought.calls.length = 0
		bought.list = []
	})

	test.each([
		{ path: '/pantry', back: '/pantry' },
		{ path: '/pantry/bulk', back: '/pantry/staples' },
		{ path: '/groceries', back: '/groceries' },
	])(
		'asks a signed-out visitor to sign in before $path, then brings them back',
		async ({ path, back }) => {
			state.signedOut = true
			const { router } = await renderRoute({ path })

			await expect
				.poll(() => router.state.location.pathname)
				.toBe('/auth/login')
			expect(router.state.location.search).toMatchObject({ redirect: back })
		},
	)

	test('lays fresh food out soonest first, then what to get, then staples', async () => {
		state.items = [
			{ ...item('salmon', 'meat'), spoils: true, daysLeft: 3 },
			{ ...item('spinach', 'vegetables'), spoils: true, daysLeft: 1 },
			{ ...item('milk', 'dairy'), spoils: true, daysLeft: 10 },
			{ ...item('garlic', 'vegetables'), level: 'low', daysLeft: 12 },
			{ ...item('eggs', 'dairy'), level: 'out', daysLeft: 12 },
			item('rice', 'grains'),
			{ ...item('oregano', 'spices'), level: 'low' },
		]

		const { screen } = await renderRoute({ path: '/pantry', session })
		const main = screen.getByRole('main')

		await expect
			.element(main.getByRole('heading', { level: 2 }).first())
			.toBeVisible()
		expect(
			main
				.getByRole('heading', { level: 2 })
				.elements()
				.map((heading) => heading.textContent),
		).toEqual(['use up first', 'get more', 'dry goods', 'spices'])

		const names = (label: string) =>
			screen
				.getByRole('region', { name: label, exact: true })
				.getByRole('link')
				.elements()
				.map((link) => link.getAttribute('aria-label'))

		expect(names('use up first')).toEqual([
			'spinach, tomorrow',
			'salmon, 3 days',
			'milk, 10 days',
		])
		// Out first.
		expect(names('get more')).toEqual(['eggs, out', 'garlic, low'])
		// What keeps says it's low on its own shelf.
		expect(names('spices')).toEqual(['oregano, low'])
		await expectPageScreenshot(screen.container, 'kitchen-first')
	})

	test('offers what is low at home under the grocery list, and lists it at a tap', async () => {
		state.items = [
			{ ...item('garlic', 'vegetables'), level: 'low' },
			item('rice', 'grains'),
		]
		bought.list = [
			{
				id: 'eggs',
				userId: 'user-1',
				text: 'eggs',
				category: 'dairy',
				brand: null,
				checkedAt: null,
				stockedId: null,
				stockedWas: null,
				createdAt: new Date(2026, 2, 2),
				recipes: [],
			},
		]

		const { screen } = await renderRoute({ path: '/groceries', session })
		const low = screen.getByRole('region', { name: 'running low at home' })

		await low.getByRole('button', { name: 'add garlic to your list' }).click()
		await expect.poll(() => bought.calls).toHaveLength(1)
		expect(bought.calls[0]?.[0]?.text).toContain('garlic')
		expect(low.getByText('rice').elements()).toEqual([])
	})

	test('shelves all your food by kind, each open until folded', async () => {
		state.items = [
			item('cumin', 'spices'),
			{ ...item('oregano', 'spices'), level: 'low' },
			item('soy sauce', 'sauces'),
			item('rice', 'grains'),
		]

		const { screen } = await renderRoute({ path: '/pantry/staples', session })
		const spices = screen.getByRole('region', { name: 'spices', exact: true })
		const fold = spices.getByRole('button', { name: /^spices/ })
		const oregano = spices.getByRole('button', { name: 'oregano, running low' })

		await expect
			.element(screen.getByRole('heading', { level: 1, name: 'all your food' }))
			.toBeVisible()
		await expect.element(fold).toHaveAttribute('aria-expanded', 'true')
		await expect.element(oregano).toBeVisible()
		await expectPageScreenshot(screen.container, 'kitchen-shelves')

		// Folded, a shelf says only what's short on it.
		await fold.click()
		await expect.element(fold).toHaveAttribute('aria-expanded', 'false')
		await expect.element(oregano).not.toBeInTheDocument()
		await expect.element(spices.getByText('1 low')).toBeVisible()

		await fold.click()
		await spices.getByRole('button', { name: 'cumin, have it' }).click()
		await expect
			.element(page.getByRole('button', { name: 'low', exact: true }))
			.toBeVisible()
	})

	test('says food is low without listing it, then lists it when asked', async () => {
		const { screen } = await renderRoute({
			path: '/pantry?item=carrots',
			session,
		})

		await expect.element(page.getByRole('dialog')).toBeVisible()
		await page.getByRole('button', { name: 'low', exact: true }).click()
		await expect.poll(() => state.items[0]?.level).toBe('low')
		expect(bought.calls).toEqual([])

		await page.getByRole('button', { name: 'add to list' }).click()
		await expect.poll(() => bought.calls).toHaveLength(1)
		expect(bought.calls[0]?.[0]?.text).toContain('carrots')
		await expect
			.element(screen.getByText('added carrots to your list'))
			.toBeVisible()
	})

	test('invites an empty kitchen to stock up', async () => {
		state.items = []

		const { screen } = await renderRoute({ path: '/pantry', session })

		await expect.element(screen.getByText('nothing here yet')).toBeVisible()
		await screen
			.getByRole('main')
			.getByRole('link', { name: 'stock up' })
			.last()
			.click()
		await expect
			.element(screen.getByRole('heading', { name: 'all your food' }))
			.toBeVisible()
	})

	test('opens all your food from the pantry, ready to type one in', async () => {
		const { screen } = await renderRoute({ path: '/pantry', session })

		await screen.getByRole('link', { name: 'add', exact: true }).click()
		await expect
			.element(screen.getByRole('heading', { name: 'all your food' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('searchbox', { name: 'find or add a food' }))
			.toHaveFocus()
	})

	test('shows a new level at the tap, before the server has it', async () => {
		let answer = () => {}

		state.held = new Promise((resolve) => {
			answer = resolve
		})

		await renderRoute({ path: '/pantry?item=carrots', session })

		await page.getByRole('button', { name: 'out', exact: true }).click()
		await expect
			.element(page.getByRole('button', { name: 'out', exact: true }))
			.toHaveAttribute('aria-pressed', 'true')
		expect(state.items[0]?.level).not.toBe('out')

		answer()
		await expect.poll(() => state.items[0]?.level).toBe('out')
	})

	test('says how much is left, and removes an item', async () => {
		state.items[0] = {
			...item('carrots', 'vegetables'),
			spoils: true,
			daysLeft: 5,
		}

		const { screen } = await renderRoute({ path: '/pantry', session })

		await screen.getByRole('link', { name: /^carrots, / }).click()
		// Opened by its row: what's short, buying more, and its dates.
		await expectIsolatedScreenshot(page.getByRole('dialog'), 'kitchen-details')
		await page.getByRole('button', { name: 'low', exact: true }).click()
		await expect.poll(() => state.items[0]?.level).toBe('low')
		await expect
			.element(page.getByRole('button', { name: 'low', exact: true }))
			.toHaveAttribute('aria-pressed', 'true')
		await expect
			.element(page.getByRole('button', { name: 'one more' }))
			.not.toBeInTheDocument()
		// Removed at once, from the pantry too, and back as it was with undo.
		await page.getByRole('button', { name: 'more for carrots' }).click()
		await page.getByRole('menuitem', { name: 'remove' }).click()
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
		await expect
			.poll(() => state.items.map((entry) => entry.id))
			.toEqual(['eggs'])
		await page.getByRole('button', { name: 'undo' }).click()
		// Back among what to get more of, as it was left.
		await expect
			.element(
				screen
					.getByRole('region', { name: 'get more' })
					.getByRole('link', { name: 'carrots, low' }),
			)
			.toBeVisible()
		expect(state.items.find((entry) => entry.id === 'carrots')).toMatchObject({
			level: 'low',
		})
	})

	test('counts eggs, a pack at a time', async () => {
		await renderRoute({ path: '/pantry?item=eggs', session })

		await page.getByRole('button', { name: 'more for eggs' }).click()
		await page.getByRole('menuitem', { name: 'bought 18 more' }).click()
		await expect.poll(() => state.items[1]?.quantity).toBe(18)
		await page.getByRole('button', { name: 'one fewer' }).click()
		await expect.poll(() => state.items[1]?.quantity).toBe(17)
		await expect
			.element(page.getByRole('status', { name: 'count' }))
			.toHaveTextContent('17')
	})

	test('adds a food from its shelf at a tap', async () => {
		const { screen } = await renderRoute({ path: '/pantry/staples', session })
		const spices = screen.getByRole('region', { name: 'spices', exact: true })

		await spices.getByRole('button', { name: 'add cumin' }).click()
		// Solid at once, kept once the server has it.
		await expect
			.element(spices.getByRole('button', { name: 'cumin, have it' }))
			.toBeVisible()
		expect(state.items.slice(2)).toEqual([
			expect.objectContaining({ name: 'cumin', category: 'spices' }),
		])
		await expect
			.element(spices.getByRole('button', { name: 'add cumin' }))
			.not.toBeInTheDocument()
	})

	test('adds a typed food the shelves don’t offer', async () => {
		const { screen } = await renderRoute({ path: '/pantry/staples', session })

		await screen
			.getByRole('searchbox', { name: 'find or add a food' })
			.fill('aleppo pepper')
		await screen.getByRole('button', { name: 'add “aleppo pepper”' }).click()
		await expect
			.poll(() => state.items.map((entry) => entry.name))
			.toContain('aleppo pepper')
	})

	test('finds what is kept or offered instead of adding it twice', async () => {
		const { screen } = await renderRoute({ path: '/pantry/staples', session })
		const find = screen.getByRole('searchbox', { name: 'find or add a food' })

		await find.fill('carrots')
		await expect
			.element(screen.getByRole('button', { name: 'carrots, have it' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('button', { name: /^add .carrots.$/ }))
			.not.toBeInTheDocument()

		await find.fill('cumin')
		await expect
			.element(screen.getByRole('button', { name: 'add cumin' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('button', { name: 'add “cumin”' }))
			.not.toBeInTheDocument()
	})

	test('takes food off its shelf while editing, with undo', async () => {
		const { screen } = await renderRoute({ path: '/pantry/staples', session })
		const fridge = screen.getByRole('region', { name: 'fridge', exact: true })

		await screen.getByRole('button', { name: 'edit' }).click()
		await expect
			.element(screen.getByText('tap what you no longer keep'))
			.toBeVisible()
		// Editing offers nothing new, only what's kept to take off.
		await expect
			.element(fridge.getByRole('button', { name: /^add / }).first())
			.not.toBeInTheDocument()
		await fridge.getByRole('button', { name: 'remove carrots' }).click()
		await expect
			.element(fridge.getByRole('button', { name: 'remove carrots' }))
			.not.toBeInTheDocument()
		await expect
			.poll(() => state.items.map((entry) => entry.id))
			.not.toContain('carrots')

		await page.getByRole('button', { name: 'undo' }).click()
		await expect
			.element(fridge.getByRole('button', { name: 'remove carrots' }))
			.toBeVisible()
	})

	test('takes a food off from its own dialog', async () => {
		const { screen } = await renderRoute({ path: '/pantry/staples', session })
		const fridge = screen.getByRole('region', { name: 'fridge', exact: true })

		await fridge.getByRole('button', { name: /^carrots, / }).click()
		await page.getByRole('button', { name: 'more for carrots' }).click()
		await page.getByRole('menuitem', { name: 'remove' }).click()
		await expect
			.element(fridge.getByRole('button', { name: /^carrots, / }))
			.not.toBeInTheDocument()
		await expect
			.poll(() => state.items.map((entry) => entry.id))
			.not.toContain('carrots')
	})

	test('keeps what old ingredient links asked for when they redirect', async () => {
		const pantry = await renderRoute({
			path: '/ingredients?spot=fridge&item=pantry-1',
			session,
		})

		await expect
			.poll(() => pantry.router.state.location.search)
			.toMatchObject({ item: 'pantry-1' })
		expect(pantry.router.state.location.pathname).toBe('/pantry')
		await pantry.screen.unmount()

		const bulk = await renderRoute({
			path: '/ingredients/bulk?cat=fruit',
			session,
		})

		// The aisle it named is the shelf it opens on.
		await expect
			.poll(() => bulk.router.state.location.pathname)
			.toBe('/pantry/staples')
		expect(bulk.router.state.location.search).toMatchObject({
			shelf: 'fridge',
		})
	})

	test('sends the old add page to all your food', async () => {
		const { screen } = await renderRoute({ path: '/ingredients/new', session })

		await expect
			.element(screen.getByRole('heading', { name: 'all your food' }))
			.toBeVisible()
	})

	test('asks about food past its days instead of dropping it', async () => {
		state.items = [
			{ ...item('spinach', 'vegetables'), expired: true, boughtDaysAgo: 9 },
			item('rice', 'grains'),
		]

		const { screen } = await renderRoute({ path: '/pantry', session })

		const check = screen.getByRole('region', { name: 'still have these?' })

		await expect.element(check.getByText(/^spinach/)).toBeVisible()
		await expectPageScreenshot(screen.container, 'kitchen-check')
		await check.getByRole('button', { name: 'still have it' }).click()
		await expect
			.element(screen.getByRole('region', { name: 'still have these?' }))
			.not.toBeInTheDocument()
	})

	test.each([
		{ to: '/pantry' as const, name: 'kitchen-pending' },
		{ to: '/groceries' as const, name: 'kitchen-groceries-pending' },
	])('draws a slow $name as the page it opens on', async ({ to, name }) => {
		const { screen, router } = await renderRoute({
			path: '/recipes/new',
			session,
		})

		state.hang = true
		void router.navigate({ to })

		await expectPendingScreenshot(screen, name)
	})
})
