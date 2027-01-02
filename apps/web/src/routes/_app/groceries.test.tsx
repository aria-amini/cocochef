import type { Planned } from '@cocochef/shared/cooking/use-in-progress-row'
import { ingredientCategory } from '@cocochef/shared/recipes/ingredient-groups'
import { idleHome } from '@tests/support/fixtures/home-now'
import { renderRoute } from '@tests/support/render/route'
import {
	expectIsolatedScreenshot,
	expectPageScreenshot,
} from '@tests/support/screenshot'
import { beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vitest/browser'

import type { getMyGroceryShare, readGroceriesAt } from '@/lib/groceries/server'

type Item = {
	id: string
	userId: string
	text: string
	category: ReturnType<typeof ingredientCategory>
	recipes: { id: string; title: string }[]
	checkedAt: Date | null
	createdAt: Date
}

// A read of the list the test holds back, to play a slow connection.
type HeldRead = { held?: Promise<void> | undefined }

const list = vi.hoisted(() => {
	const items: Item[] = []

	// Signed out, the server keeps no list.
	// Lines put away into the kitchen when the cart was cleared.
	const stocked: string[] = []

	// The next read of the list waits for this.
	const read: HeldRead = {}

	// Clearing the cart waits for this.
	const clear: HeldRead = {}

	// Nothing reaches the server.
	const noSignal = () => {
		if (list.offline) throw new TypeError('Failed to fetch')
	}

	return {
		items,
		signedOut: false,
		offline: false,
		noSignal,
		stocked,
		read,
		clear,
	}
})

const make = (text: string, extra: Partial<Item> = {}): Item => ({
	id: crypto.randomUUID(),
	userId: 'user-1',
	text,
	category: ingredientCategory(text),
	recipes: [],
	checkedAt: null,
	createdAt: new Date(),
	...extra,
})

// What the cook already keeps, for the finish dialog to say what saving does.
const kept = vi.hoisted(() => {
	const items: { name: string; level: 'plenty' | 'low' | 'out' }[] = []

	return { items }
})

vi.mock('@/lib/pantry/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/pantry/server')>()),
	listPantry: () => Promise.resolve(kept.items),
	pantryOnHand: async () => [],
}))

// The list's link while shared, and the list as a link to it shows it.
type Sharing = {
	link: Awaited<ReturnType<typeof getMyGroceryShare>>
	shown: Awaited<ReturnType<typeof readGroceriesAt>>
}

const sharing = vi.hoisted(() => {
	const state: Sharing = { link: null, shown: null }

	return state
})

const token = 'nh-zfpoKW06Rdyg_Z_BONw'

const cleared = vi.hoisted(() => {
	const items: Item[] = []

	return { items }
})

vi.mock('@/lib/groceries/server', () => ({
	getMyGroceryShare: async () => sharing.link,
	shareGroceries: async () => {
		sharing.link = { path: `/cook/groceries/${token}`, lastOpenedAt: null }

		return sharing.link
	},
	stopSharingGroceries: async () => {
		sharing.link = null
	},
	readGroceriesAt: async ({ data }: { data: { token: string } }) =>
		data.token === token ? sharing.shown : null,
	setGroceryBrand: vi.fn(),
	recipeLinesGoing: async () => 0,
	// As the server has it when the read starts, however long it takes.
	listGroceries: async () => {
		list.noSignal()

		const items = list.signedOut ? null : list.items

		await list.read.held

		return items
	},
	countWaitingGroceries: () =>
		Promise.resolve(list.items.filter((item) => !item.checkedAt).length),
	// Under the id it was sent, as the server keeps it.
	addGroceries: async ({ data }: { data: { id: string; text: string }[] }) => {
		list.noSignal()
		const added = data.map((row) => make(row.text, { id: row.id }))
		list.items = [...list.items, ...added]

		return added
	},
	setGroceryChecked: async ({
		data,
	}: {
		data: { id: string; checked: boolean }
	}) => {
		list.noSignal()

		if (list.signedOut)
			throw Object.assign(new Error('signed out'), { status: 401 })

		list.items = list.items.map((item) =>
			item.id === data.id
				? { ...item, checkedAt: data.checked ? new Date() : null }
				: item,
		)

		return null
	},
	joinGrocery: vi.fn(),
	renameGrocery: ({ data }: { data: { id: string; text: string } }) => {
		list.items = list.items.map((item) =>
			item.id === data.id
				? { ...item, text: data.text, category: ingredientCategory(data.text) }
				: item,
		)

		return Promise.resolve(null)
	},
	deleteGrocery: ({ data }: { data: { id: string } }) => {
		list.items = list.items.filter((item) => item.id !== data.id)

		return Promise.resolve()
	},
	clearCheckedGroceries: async () => {
		await list.clear.held
		const ticked = list.items.filter((item) => item.checkedAt)
		list.stocked.push(...ticked.map((item) => item.id))
		list.items = list.items.filter((item) => !item.checkedAt)

		return {
			cleared: ticked.length,
			restocked: 0,
			added: ticked.length,
			undo: { lines: ticked, topped: [], made: [] },
		}
	},
	// What it hands back holds the lines, which undo puts back.
	clearGroceries: async () => {
		cleared.items = list.items
		list.items = []

		return { undo: { lines: cleared.items, topped: [], made: [] } }
	},
	restoreCart: async () => {
		list.items = [...list.items, ...cleared.items]

		return []
	},
	leaveGrocery: vi.fn(),
}))

// The dinners the list is for.
const dinners = vi.hoisted(() => ({
	plans: new Array<Planned>(),
	start: vi.fn(async () => ({ putAway: 0 })),
}))

// Home, where a finished shop ends.
vi.mock('@/lib/home/server', () => ({ homeNow: async () => idleHome }))

vi.mock('@/lib/cooking/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/cooking/server')>()),
	getCooking: async () => null,
	listInProgress: async () => dinners.plans,
	startCook: dinners.start,
}))

vi.mock('@/lib/discover/server', () => ({
	dinnerRows: async () => ({ uses: null, quick: [], popular: [] }),
	dinnersUsing: async () => [],
	moreDinners: async () => ({ dishes: [], next: null }),
	searchRecipes: async () => ({ results: [] }),
	popularRecipes: async () => ({ results: [] }),
}))

// The row items are added in, at the end of the list: opened by the add row,
// or the empty list's own.
async function addField(
	screen: Awaited<ReturnType<typeof renderRoute>>['screen'],
) {
	await screen.getByRole('button', { name: 'add something' }).click()

	return screen.getByRole('combobox', { name: 'add an item' })
}

// Rows travel and counts pop as items are ticked: a screenshot waits for
// all of it to come to rest, or it catches a frame mid-move.
async function settled() {
	await expect
		.poll(() =>
			[
				...document.querySelectorAll<HTMLElement>(
					'li[style*="transform"], section[style*="transform"]',
				),
			].every((node) => ['', 'none'].includes(node.style.transform)),
		)
		.toBe(true)
}

const session = {
	user: { id: 'user-1', name: 'Cook', email: 'cook@example.com' },
	session: { id: 'session-1', token: 'token' },
}

describe('groceries', () => {
	beforeEach(() => {
		list.items = []
		list.signedOut = false
		list.offline = false
		list.read.held = undefined
		list.clear.held = undefined
		list.stocked.length = 0
		kept.items = []
		dinners.plans = []
		cleared.items = []
		sharing.link = null
		sharing.shown = null
	})

	test('invites an empty list to add, not to go elsewhere', async () => {
		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		await expect
			.element(screen.getByRole('heading', { name: 'nothing to buy' }))
			.toBeVisible()
		// Nothing to change, so nothing to share.
		await expect
			.element(screen.getByRole('button', { name: 'share list' }))
			.not.toBeInTheDocument()
		// Nothing in the cart, so nothing to clear.
		await expect
			.element(screen.getByRole('button', { name: 'done shopping' }))
			.not.toBeInTheDocument()
		await expectPageScreenshot(screen.container, 'groceries-empty')

		await screen.getByRole('button', { name: 'add something' }).click()
		await expect
			.element(screen.getByRole('combobox', { name: 'add an item' }))
			.toHaveFocus()
	})

	test('shelves the list by aisle, and ticks a food where it is', async () => {
		list.items = [
			make('2 cloves garlic', {
				recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
			}),
			make('2 tbsp butter', {
				recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
			}),
			make('1 onion'),
		]

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		const vegetables = screen.getByRole('region', {
			name: 'vegetables & herbs',
		})

		await expect
			.element(vegetables.getByRole('checkbox', { name: '1 onion' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('heading', { name: '3 to buy' }))
			.toBeVisible()
		// Nothing is ticked yet, so there is nothing to clear.
		await expect
			.element(screen.getByRole('button', { name: 'done shopping' }))
			.not.toBeInTheDocument()
		await expectPageScreenshot(screen.container, 'groceries')

		// Typed items go in one after another and find their own aisle.
		const field = await addField(screen)
		await field.fill('paprika')
		await userEvent.keyboard('{Enter}')
		await expect.element(field).toHaveValue('')
		await expect
			.element(
				screen
					.getByRole('region', { name: 'spices' })
					.getByRole('checkbox', { name: 'paprika' }),
			)
			.toBeVisible()

		const order = () =>
			vegetables
				.getByRole('checkbox')
				.all()
				.map((box) => box.element().getAttribute('aria-label'))

		// A ticked item stays put, so the next tap lands where it was aimed, and
		// the list says how much is left.
		await screen.getByRole('checkbox', { name: '2 cloves garlic' }).click()
		await expect
			.element(screen.getByRole('checkbox', { name: '2 cloves garlic' }))
			.toBeChecked()
		await expect
			.element(screen.getByRole('heading', { name: '3 to buy' }))
			.toBeVisible()
		await expect.element(screen.getByText('1 ticked')).toBeVisible()
		await settled()
		expect(order()).toEqual(['2 cloves garlic', '1 onion'])
		await expectPageScreenshot(screen.container, 'groceries-shopping')
		// A tick only puts it in the cart.
		expect(list.stocked).toEqual([])
	})

	test('does not add an item already waiting, and takes one back out of the cart', async () => {
		list.items = [make('milk'), make('eggs', { checkedAt: new Date() })]

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		const field = await addField(screen)

		await field.fill('Milk')
		await screen.getByRole('button', { name: 'add', exact: true }).click()
		await expect.element(screen.getByText('already on your list')).toBeVisible()
		expect(
			screen.getByRole('checkbox', { name: /^milk$/i }).all(),
		).toHaveLength(1)

		await field.fill('eggs')
		await screen.getByRole('button', { name: 'add', exact: true }).click()
		await expect.element(screen.getByText('back on your list')).toBeVisible()
		await expect
			.element(screen.getByRole('checkbox', { name: 'eggs' }))
			.not.toBeChecked()
		expect(list.items).toHaveLength(2)
	})

	test('ticks a food at its box, and opens it to change at its name', async () => {
		list.items = [make('1 onion'), make('milk')]

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		const onion = screen.getByRole('checkbox', { name: '1 onion' })

		await onion.click()
		await expect.poll(() => list.items[0]?.checkedAt).toBeInstanceOf(Date)
		await expect.element(onion).toBeChecked()

		await screen.getByRole('button', { name: 'edit 1 onion' }).click()
		await expect
			.element(screen.getByRole('textbox', { name: 'name of 1 onion' }))
			.toHaveFocus()
		expect(list.items[0]?.checkedAt).toBeInstanceOf(Date)
	})

	test('keeps ticks shown while the list is slow to read again', async () => {
		list.items = [make('1 onion'), make('milk')]

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		const ticked = (name: string) => {
			const box = screen.getByRole('checkbox', { name }).element()

			return box instanceof HTMLInputElement && box.checked
		}

		// On a slow connection the list's read after a tick takes a while, and
		// the cook ticks the next item meanwhile.
		let arrive = () => {}

		list.read.held = new Promise((resolve) => {
			arrive = resolve
		})
		await screen.getByRole('checkbox', { name: '1 onion' }).click()
		await expect.poll(() => list.items[0]?.checkedAt).toBeInstanceOf(Date)
		await screen.getByRole('checkbox', { name: 'milk' }).click()
		await expect.poll(() => list.items[1]?.checkedAt).toBeInstanceOf(Date)
		await new Promise((resolve) => setTimeout(resolve, 300))
		expect(ticked('1 onion')).toBe(true)
		expect(ticked('milk')).toBe(true)

		arrive()
		await new Promise((resolve) => setTimeout(resolve, 500))
		expect(ticked('1 onion')).toBe(true)
		expect(ticked('milk')).toBe(true)
	})

	test('keeps what changes with no signal, and sends it once there is one', async () => {
		const onion = make('1 onion')
		list.items = [onion]

		const { screen, router } = await renderRoute({
			path: '/groceries',
			session,
		})

		const box = screen.getByRole('checkbox', { name: '1 onion' })

		list.offline = true
		await box.click()
		await expect
			.element(screen.getByText('no signal: 1 change waiting to send'))
			.toBeVisible()
		await expect.element(box).toBeChecked()

		const field = await addField(screen)

		await field.fill('milk')
		await userEvent.keyboard('{Enter}')
		await expect
			.element(screen.getByText('no signal: 2 changes waiting to send'))
			.toBeVisible()

		// A read that can't be made leaves the list up, with its changes.
		await router.invalidate({ sync: true })
		await expect.element(box).toBeChecked()
		await expect
			.element(screen.getByRole('checkbox', { name: 'milk' }))
			.toBeVisible()
		expect(list.items).toEqual([onion])

		list.offline = false
		window.dispatchEvent(new Event('online'))
		await expect
			.poll(() => list.items.map((item) => [item.text, !!item.checkedAt]))
			.toEqual([
				['1 onion', true],
				['milk', false],
			])
		await expect
			.element(screen.getByText(/waiting to send/))
			.not.toBeInTheDocument()
		await expect.element(box).toBeChecked()
	})

	test('a tick once the session has ended leads to sign-in, and lands after it', async () => {
		list.items = [make('1 onion')]

		const { screen, router } = await renderRoute({
			path: '/groceries',
			session,
		})

		list.signedOut = true

		const box = screen.getByRole('checkbox', { name: '1 onion' })

		await box.click()
		await expect.poll(() => router.state.location.pathname).toBe('/auth/login')
		await expect.element(box).not.toBeInTheDocument()
		expect(list.items[0]?.checkedAt).toBeNull()

		list.signedOut = false
		await router.navigate({ to: '/groceries' })
		await expect.poll(() => list.items[0]?.checkedAt).toBeInstanceOf(Date)
	})

	test('editing, changes each item in place', async () => {
		list.items = [
			make('1 onion', {
				recipes: [
					{ id: 'recipe-2', title: 'french onion soup' },
					{ id: 'recipe-1', title: 'miso butter pasta' },
				],
			}),
			make('milk'),
		]

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		// A row says only how many dishes it is for: which ones is said up close.
		await expect.element(screen.getByText(/for 2 dishes/)).toBeVisible()
		await expect
			.element(screen.getByText('french onion soup'))
			.not.toBeInTheDocument()

		await screen.getByRole('button', { name: 'edit 1 onion' }).click()

		// The amount steps in a shop's units, right on the row.
		const more = screen.getByRole('button', { name: 'more onion' })
		const moreButton = more.element()

		await more.click()
		await expect.poll(() => list.items[0]?.text).toBe('2 onion')
		// Stepping keeps the row, so keyboard focus on the button isn't lost.
		expect(moreButton.isConnected).toBe(true)

		// The name is retyped in place and keeps its amount.
		const name = screen.getByRole('textbox', { name: 'name of 2 onion' })

		await name.fill('red onion')
		await userEvent.keyboard('{Enter}')
		await expect.poll(() => list.items[0]?.text).toBe('2 red onion')

		// Kept, the row closes.
		const row = screen.getByRole('button', { name: 'edit 2 red onion' })

		await row.click()
		await expect
			.element(screen.getByRole('textbox', { name: 'name of 2 red onion' }))
			.toHaveFocus()
		await expectPageScreenshot(screen.container, 'groceries-edit')

		// Escape takes an edit back: nothing is saved for it.
		const renamed = screen.getByRole('textbox', { name: 'name of 2 red onion' })

		await renamed.fill('purple onion')
		await userEvent.keyboard('{Escape}')
		await expect.element(renamed).not.toBeInTheDocument()
		expect(list.items[0]?.text).toBe('2 red onion')

		// The amount's label opens its units; a new unit starts over.
		await row.click()
		await screen
			.getByRole('button', { name: 'amount of red onion, change units' })
			.click()
		const sheet = page.getByRole('dialog', { name: '2 red onion' })

		await expect
			.element(sheet.getByRole('link', { name: 'french onion soup' }))
			.toHaveAttribute('href', '/recipes/recipe-2')
		await expect
			.element(sheet.getByRole('link', { name: 'miso butter pasta' }))
			.toBeVisible()
		await sheet.getByRole('button', { name: 'lb' }).click()
		await expect
			.element(sheet.getByRole('textbox'))
			.toHaveValue('1 lb red onion')
		await expectIsolatedScreenshot(sheet, 'groceries-item')
		await sheet.getByRole('button', { name: 'done' }).click()
		await expect.poll(() => list.items[0]?.text).toBe('1 lb red onion')

		// A name still being typed as the units open is kept.
		await screen.getByRole('button', { name: 'edit 1 lb red onion' }).click()
		await screen
			.getByRole('textbox', { name: 'name of 1 lb red onion' })
			.fill('shallots')
		await screen
			.getByRole('button', { name: 'amount of red onion, change units' })
			.click()
		await expect.poll(() => list.items[0]?.text).toBe('1 lb shallots')
		await page.getByRole('button', { name: 'done', exact: true }).click()
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
		expect(list.items[0]?.text).toBe('1 lb shallots')
	})

	test('says when everything is in the cart', async () => {
		list.items = [make('1 onion'), make('soy sauce', { checkedAt: new Date() })]

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		await screen.getByRole('checkbox', { name: '1 onion' }).click()
		await expect
			.element(screen.getByRole('heading', { name: 'all in the cart' }))
			.toBeVisible()
		await settled()
		await expectPageScreenshot(screen.container, 'groceries-done')
	})

	test('clears what is ticked into the pantry, and goes home once nothing is left', async () => {
		const milk = make('milk', { checkedAt: new Date() })
		const eggs = make('eggs', { checkedAt: new Date() })
		list.items = [milk, eggs, make('1 onion')]

		const { screen, router } = await renderRoute({
			path: '/groceries',
			session,
		})

		await screen.getByRole('button', { name: 'done shopping' }).click()

		await expect
			.element(screen.getByText('put 2 foods in your pantry'))
			.toBeVisible()
		expect(list.stocked).toEqual([milk.id, eggs.id])
		// What wasn't bought stays listed, and the cook with it.
		await expect
			.element(screen.getByRole('heading', { name: '1 to buy' }))
			.toBeVisible()
		expect(router.state.location.pathname).toBe('/groceries')

		await screen.getByRole('checkbox', { name: '1 onion' }).click()
		await screen.getByRole('button', { name: 'done shopping' }).click()
		// Home's code is loaded here for the first time, which takes a while.
		await expect
			.poll(() => router.state.location.pathname, { timeout: 10_000 })
			.toBe('/')
	})

	test('clears the whole list once asked, putting nothing in the pantry, with undo', async () => {
		list.items = [make('milk', { checkedAt: new Date() }), make('1 onion')]

		const { screen } = await renderRoute({ path: '/groceries', session })
		const clear = screen.getByRole('button', { name: 'clear all' })

		const asked = page.getByRole('dialog', { name: 'clear the whole list?' })

		await clear.click()
		await asked.getByRole('button', { name: 'keep it' }).click()
		await expect.element(asked).not.toBeInTheDocument()
		expect(list.items).toHaveLength(2)

		await clear.click()
		await asked.getByRole('button', { name: 'clear all' }).click()
		await expect
			.element(screen.getByRole('heading', { name: 'nothing to buy' }))
			.toBeVisible()
		expect(list.stocked).toEqual([])

		await page.getByRole('button', { name: 'undo' }).click()
		await expect
			.element(screen.getByRole('heading', { name: '1 to buy' }))
			.toBeVisible()
	})

	test('offers to start the dinner a finished shop was for', async () => {
		list.items = [
			make('1 onion', {
				recipes: [{ id: 'chili', title: 'green chili' }],
			}),
		]
		dinners.plans = [
			{
				recipeId: 'chili',
				title: 'green chili',
				ingredients: ['1 onion'],
				steps: [],
				skipped: [],
				plannedAt: new Date(),
				cooking: false,
				imageUrl: null,
				sourceUrl: null,
				siteName: undefined,
			},
		]

		const { screen, router } = await renderRoute({
			path: '/groceries',
			session,
		})

		await screen.getByRole('checkbox', { name: '1 onion' }).click()
		await screen.getByRole('button', { name: 'done shopping' }).click()
		await expect.element(screen.getByText('has all its food')).toBeVisible()
		expect(router.state.location.pathname).toBe('/groceries')
		await screen.getByRole('link', { name: 'start cooking' }).click()
		await expect.poll(() => dinners.start.mock.calls).toHaveLength(1)
	})

	test('clearing the list stays where the cook went meanwhile', async () => {
		list.items = [make('milk', { checkedAt: new Date() })]
		let resolve: () => void = () => undefined

		const promise = new Promise<void>((done) => {
			resolve = done
		})

		list.clear.held = promise

		const { screen, router } = await renderRoute({
			path: '/groceries',
			session,
		})

		await screen.getByRole('button', { name: 'done shopping' }).click()
		// The kitchen waits for the list to settle, so its page is still loading.
		void router.navigate({ to: '/pantry' })
		await expect.poll(() => router.state.location.pathname).toBe('/pantry')
		resolve()
		await expect.poll(() => list.stocked).toHaveLength(1)
		await new Promise((done) => setTimeout(done, 200))
		expect(router.state.location.pathname).toBe('/pantry')
	})

	test('finishes a food from its first letters, and steps its amount', async () => {
		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		const field = await addField(screen)

		await field.fill('garl')
		await screen.getByRole('option', { name: 'garlic' }).click()
		await expect.element(field).toHaveValue('garlic')

		const amount = screen.getByRole('toolbar', { name: 'amount' })

		await amount.getByRole('button', { name: 'more' }).click()
		await expect.element(field).toHaveValue('1 garlic')
		await userEvent.keyboard('{Enter}')
		await expect
			.poll(() => list.items.map((item) => item.text))
			.toEqual(['1 garlic'])
	})

	test('keeps the phone row open for the next item, and says where each went', async () => {
		if (window.innerWidth >= 768) return

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		const field = await addField(screen)
		await expect.element(field).toHaveFocus()
		await field.fill('milk')
		// Drawn as the item it will be, with its picture once it is named.
		await expectPageScreenshot(screen.container, 'groceries-draft')
		await userEvent.keyboard('{Enter}')
		await expect
			.element(screen.getByText('added to dairy & eggs'))
			.toBeVisible()
		await expect.element(field).toHaveFocus()

		// Enter on the empty row puts it away.
		await userEvent.keyboard('{Enter}')
		await expect.element(field).not.toBeInTheDocument()
		await expect
			.element(screen.getByRole('button', { name: 'add something' }))
			.toBeVisible()
		expect(list.items.map((item) => item.text)).toEqual(['milk'])
	})

	test('in the shop, a swipe left takes a row off the list, untouched by the pantry', async () => {
		list.items = [make('milk'), make('eggs')]

		const { screen } = await renderRoute({ path: '/groceries', session })
		const milk = screen.getByRole('checkbox', { name: 'milk' })

		await expect.element(milk).toBeVisible()

		// A finger on the row, dragged well to the left and let go.
		const row = milk.element().closest('label')

		if (!row) throw new Error('missing row')

		const box = row.getBoundingClientRect()
		const y = box.top + box.height / 2

		const at = (type: string, x: number) =>
			new PointerEvent(type, {
				bubbles: true,
				clientX: x,
				clientY: y,
				pointerId: 1,
				isPrimary: true,
				pointerType: 'touch',
				buttons: type === 'pointerup' ? 0 : 1,
			})

		row.dispatchEvent(at('pointerdown', box.right - 20))

		for (let step = 1; step <= 8; step++) {
			window.dispatchEvent(at('pointermove', box.right - 20 - step * 25))
			await new Promise((done) => requestAnimationFrame(done))
		}

		window.dispatchEvent(at('pointerup', box.right - 220))

		await expect
			.poll(() => list.items.map((item) => item.text))
			.toEqual(['eggs'])
		// Gone, not ticked: nothing for putting away to stock.
		expect(list.stocked).toEqual([])
		await expect.element(page.getByText('removed milk')).toBeVisible()
	})

	// A phone's row is swiped off instead.
	test.runIf(window.innerWidth >= 768)(
		'editing, takes an item off with undo',
		async () => {
			list.items = [make('1 onion')]

			const { screen } = await renderRoute({
				path: '/groceries',
				session,
			})

			await screen.getByRole('button', { name: 'edit 1 onion' }).click()
			await screen.getByRole('button', { name: 'remove 1 onion' }).click()
			await expect
				.element(screen.getByRole('checkbox', { name: '1 onion' }))
				.not.toBeInTheDocument()
			expect(list.items).toEqual([])

			await screen.getByRole('button', { name: 'undo' }).click()
			await expect
				.element(screen.getByRole('checkbox', { name: '1 onion' }))
				.toBeVisible()
			expect(list.items.map((item) => item.text)).toEqual(['1 onion'])
		},
	)

	test('steps an amount on a phone without closing the row', async () => {
		if (window.innerWidth >= 768) return
		list.items = [make('1 onion')]

		const { screen } = await renderRoute({
			path: '/groceries',
			session,
		})

		await screen.getByRole('button', { name: 'add something' }).click()

		const field = screen.getByRole('combobox', { name: 'add an item' })

		await field.fill('milk')

		// A phone takes focus off the field as the plus is touched, before its
		// click; the row stays open and the plus still steps the amount.
		const more = screen.getByRole('button', { name: 'more' })

		more
			.element()
			.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
		field.element().dispatchEvent(new FocusEvent('blur'))
		field.element().dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
		await more.click()

		await expect.element(field).toHaveValue('1 milk')
		await expect.element(field).toHaveFocus()
		expect(list.items.map((item) => item.text)).toEqual(['1 onion'])
	})

	test('shares the list by a link, and stops sharing it', async () => {
		list.items = [make('1 onion'), make('whole milk')]

		const { screen } = await renderRoute({ path: '/groceries', session })

		await screen.getByRole('button', { name: 'share list' }).click()

		const dialog = screen.getByRole('dialog', { name: 'share list' })
		await dialog.getByRole('button', { name: 'share list' }).click()
		await expect
			.element(dialog.getByRole('link', { name: `/cook/groceries/${token}` }))
			.toBeVisible()
		await expect.element(dialog.getByText('not opened yet')).toBeVisible()
		await expectIsolatedScreenshot(dialog, 'groceries-shared-link')

		await dialog.getByRole('button', { name: 'stop sharing' }).click()
		await expect
			.element(dialog.getByRole('button', { name: 'share list' }))
			.toBeVisible()
		await expect
			.element(dialog.getByRole('link', { name: /groceries/ }))
			.not.toBeInTheDocument()
	})

	test('a shared link shows the list by aisle, with nothing to change', async () => {
		sharing.shown = {
			handle: 'cook',
			displayName: 'Sam',
			items: [
				{
					id: 'a',
					text: '2 yellow onions',
					brand: null,
					category: 'vegetables',
					inCart: false,
				},
				{
					id: 'b',
					text: 'sourdough bread',
					brand: null,
					category: 'grains',
					inCart: false,
				},
				{
					id: 'c',
					text: 'whole milk',
					brand: 'Horizon',
					category: 'dairy',
					inCart: true,
				},
			],
		}

		const { screen } = await renderRoute({ path: `/cook/groceries/${token}` })

		await expect
			.element(screen.getByRole('heading', { name: "Sam's groceries" }))
			.toBeVisible()
		await expect
			.element(
				screen
					.getByRole('region', { name: 'in the cart' })
					.getByText(/whole milk/),
			)
			.toBeVisible()
		await expect
			.element(screen.getByRole('checkbox').first())
			.not.toBeInTheDocument()
		await expectPageScreenshot(screen.container, 'groceries-shared-page')
	})

	test('a stopped or made-up link finds nothing', async () => {
		const { screen } = await renderRoute({
			path: '/cook/groceries/AAAAAAAAAAAAAAAAAAAAAA',
		})

		await expect
			.element(screen.getByRole('heading', { name: "Sam's groceries" }))
			.not.toBeInTheDocument()
		await expect
			.element(screen.getByRole('heading', { name: "this list isn't shared" }))
			.toBeVisible()
	})
})
