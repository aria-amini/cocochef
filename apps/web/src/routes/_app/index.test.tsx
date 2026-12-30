import { inTurn } from '@cocochef/shared/groceries/use-next-grocery'
import { idleHome as idle } from '@tests/support/fixtures/home-now'
import { renderRoute } from '@tests/support/render/route'
import { expectPageScreenshot } from '@tests/support/screenshot'
import { isPhone } from '@tests/support/viewport'
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from 'vite-plus/test'
import { page } from 'vitest/browser'

import type { homeNow } from '@/lib/home/server'

const home = vi.hoisted(() => ({
	now: vi.fn(),
	inProgress: vi.fn(),
	groceries: vi.fn(),
	addGroceries: vi.fn(),
	setGroceryChecked: vi.fn(),
	deleteGrocery: vi.fn(),
	dropPlan: vi.fn(),
	planCook: vi.fn(),
	startCook: vi.fn(async () => ({ putAway: 0 })),
}))

const server = vi.hoisted(() => ({
	search: vi.fn(),
	popular: vi.fn(),
	recipe: vi.fn(),
	dinners: vi.fn(),
}))

vi.mock('@/lib/home/server', () => ({
	homeNow: home.now,
}))

// Nothing in progress unless a test says so.
vi.mock('@/lib/cooking/server', () => ({
	listActiveCooking: async () => [],
	getCooking: async () => null,
	listCooked: async () => [],
	startCook: home.startCook,
	updateCooking: vi.fn(),
	listInProgress: () => home.inProgress(),
	getPlan: async () => null,
	planCook: home.planCook,
	dropPlan: home.dropPlan,
	finishCook: vi.fn(),
	unfinishCook: vi.fn(),
}))

vi.mock('@/lib/groceries/server', () => ({
	getMyGroceryShare: async () => null,
	shareGroceries: vi.fn(),
	stopSharingGroceries: vi.fn(),
	readGroceriesAt: async () => null,
	setGroceryBrand: vi.fn(),
	recipeLinesGoing: async () => 0,
	listGroceries: () => home.groceries(),
	countWaitingGroceries: async () => 0,
	addGroceries: home.addGroceries,
	setGroceryChecked: home.setGroceryChecked,
	renameGrocery: vi.fn(),
	deleteGrocery: home.deleteGrocery,
	clearCheckedGroceries: vi.fn(),
	restoreCart: vi.fn(),
	leaveGrocery: vi.fn(),
}))

vi.mock('@/lib/pantry/server', async (importOriginal) => ({
	...(await importOriginal<object>()),
	pantryOnHand: async () => [],
}))

vi.mock('@/lib/discover/server', () => ({
	dinnerRows: server.dinners,
	searchRecipes: server.search,
	popularRecipes: server.popular,
}))

vi.mock('@/lib/import/server', () => ({
	importRecipe: vi.fn(),
	peekRecipes: async () => [],
}))

vi.mock('@/lib/recipes/server', async (importOriginal) => ({
	...(await importOriginal<object>()),
	listShelf: () =>
		Promise.resolve({ recipes: [], signedIn: true, inProgress: [] }),
	getRecipe: server.recipe,
	saveRecipe: vi.fn(),
}))

const session = {
	user: { id: 'user-1', name: 'Cook', email: 'cook@example.com' },
	session: { id: 'session-1', token: 'token' },
}

type Now = Awaited<ReturnType<typeof homeNow>>

const noDinners = { uses: null, quick: [], popular: [] }

const cooking: NonNullable<Now['cooking']> = {
	recipeId: 'pasta',
	title: 'miso butter pasta',
	sourceUrl: null,
	siteName: undefined,
	imageUrl: null,
	minutesIn: 12,
	steps: 6,
	on: 3,
	step: 'toss the pasta with the miso butter',
	next: 'grate in the parmesan',
}

const chili: Now['plans'][number] = {
	recipeId: 'chili',
	skipped: [],
	plannedAt: new Date(2026, 10, 12),
	title: 'green chili',
	imageUrl: null,
	sourceUrl: null,
	siteName: undefined,
	ingredients: ['1 onion'],
	steps: [],
	cooking: false,
}

const line = (
	text: string,
	more: Partial<Now['groceries'][number]> = {},
): Now['groceries'][number] => ({
	id: text,
	userId: 'user-1',
	text,
	category: 'other',
	brand: null,
	checkedAt: null,
	stockedId: null,
	stockedWas: null,
	createdAt: new Date(2026, 10, 12),
	recipes: [],
	...more,
})

const found = (recipeId: string, title: string) => ({
	recipeId,
	title,
	siteName: 'Example',
	saved: false,
	draft: false,
	ingredientMatches: [],
})

const dinner = (recipeId: string, title: string, totalMinutes: number) => ({
	...found(recipeId, title),
	imageUrl: '/sprites/pantry/apple.png',
	totalMinutes,
	tags: { cuisines: ['thai'], flavors: [], proteins: ['chicken'], forms: [] },
})

// What home read with its page, and reads again once it is open.
function homeHas(now: Partial<Now>) {
	home.now.mockResolvedValue({ ...idle, ...now })
	home.inProgress.mockResolvedValue(now.plans ?? [])
	home.groceries.mockResolvedValue(now.groceries ?? [])
}

function offersDinners() {
	server.popular.mockResolvedValue({
		results: [dinner('curry', 'green curry', 40)],
		counts: {
			cuisines: [{ name: 'thai', sprite: '', flag: 'th', count: 3 }],
			flavors: [],
			proteins: [],
			forms: [],
		},
	})
	server.dinners.mockResolvedValue({
		uses: null,
		popular: [dinner('curry', 'green curry', 40)],
		quick: [dinner('stir-fry', 'chicken stir fry', 20)],
	})
}

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

async function openSearch(screen: Screen) {
	await screen.getByRole('button', { name: 'find a recipe' }).click()
	await expect
		.element(screen.getByRole('combobox', { name: 'find a recipe' }))
		.toHaveFocus()
}

describe('home', () => {
	beforeEach(() => {
		// The cat names the day, so the captures need a fixed one: a Thursday
		// morning. Only the date is held; timers still run.
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date(2026, 10, 12, 9))
		home.now.mockReset().mockResolvedValue(idle)
		home.inProgress.mockReset().mockResolvedValue([])
		home.groceries.mockReset().mockResolvedValue([])
		home.addGroceries.mockReset().mockResolvedValue([])
		server.search.mockReset().mockResolvedValue({ results: [] })
		server.popular.mockReset().mockResolvedValue({ results: [] })
		server.recipe.mockReset().mockResolvedValue(null)
		server.dinners.mockReset().mockResolvedValue(noDinners)
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	test('leads with the recipe being cooked', async () => {
		homeHas({ cooking })

		const { screen } = await renderRoute({ path: '/', session })
		const tonight = screen.getByRole('region', { name: 'tonight' })

		await expect
			.element(tonight.getByRole('link', { name: 'miso butter pasta' }))
			.toBeVisible()
		await expect.element(tonight.getByText('step 3 of 6')).toBeVisible()
		await expect
			.element(tonight.getByRole('link', { name: 'keep cooking' }))
			.toHaveAttribute('href', '/cooking?recipe=pasta')
		await expectPageScreenshot(screen.container, 'home-cooking')
	})

	test('fills the progress bar once every step is done', async () => {
		// The colors of the bar's six parts, one part to a step.
		const bar = (screen: Screen) =>
			[
				...screen
					.getByRole('region', { name: 'miso butter pasta' })
					.element()
					.querySelectorAll('div[aria-hidden] > span'),
			].map((part) => getComputedStyle(part).backgroundColor)

		homeHas({ cooking })

		const midway = await renderRoute({ path: '/', session })

		await expect.element(midway.screen.getByText('step 3 of 6')).toBeVisible()

		const [done, , now] = bar(midway.screen)

		expect(now).not.toBe(done)
		expect(bar(midway.screen)).toEqual([done, done, now, now, now, now])
		await midway.screen.unmount()

		homeHas({ cooking: { ...cooking, on: 6, step: null, next: null } })

		const finished = await renderRoute({ path: '/', session })

		await expect
			.element(finished.screen.getByRole('link', { name: 'keep cooking' }))
			.toBeVisible()
		expect(bar(finished.screen)).toEqual(Array(6).fill(done))
	})

	test('leads with the shop under way', async () => {
		homeHas({
			groceries: [
				line('butter', { checkedAt: new Date() }),
				...['1 onion', '2 limes', 'eggs', 'salmon', 'milk'].map((text) =>
					line(text),
				),
			],
		})

		const { screen } = await renderRoute({ path: '/', session })
		const groceries = screen.getByRole('region', { name: 'groceries' })

		// What is in the cart is no longer to buy.
		await expect.element(groceries.getByText('5 to buy')).toBeVisible()
		await expect
			.element(
				groceries.getByRole('link', {
					name: isPhone() ? '5 to buy' : 'keep shopping',
				}),
			)
			.toHaveAttribute('href', '/groceries')
		await expectPageScreenshot(screen.container, 'home-shopping')
	})

	test('points to the groceries as soon as the list has anything on it', async () => {
		homeHas({ groceries: [line('milk'), line('eggs')] })

		const { screen } = await renderRoute({ path: '/', session })

		await expect
			.element(
				screen.getByRole('region', { name: 'groceries' }).getByRole('link', {
					name: isPhone() ? '2 to buy' : 'start shopping',
				}),
			)
			.toHaveAttribute('href', '/groceries')
	})

	test('sends a planned recipe to the shop while its food is on the list, then to the stove', async () => {
		const onion = line('1 onion', {
			recipes: [{ id: 'chili', title: 'green chili', made: true }],
		})

		homeHas({ plans: [chili], groceries: [onion] })

		const before = await renderRoute({ path: '/', session })
		const tonight = before.screen.getByRole('region', { name: 'tonight' })

		await expect.element(tonight.getByText('1 to buy')).toBeVisible()
		await expect
			.element(tonight.getByRole('link', { name: 'go shopping' }))
			.toHaveAttribute('href', '/groceries')
		await expect
			.element(tonight.getByRole('button', { name: 'start cooking' }))
			.not.toBeInTheDocument()
		await before.screen.unmount()

		homeHas({
			plans: [chili],
			groceries: [{ ...onion, checkedAt: new Date() }],
		})

		const { screen } = await renderRoute({ path: '/', session })

		await expect.element(screen.getByText('ready to cook')).toBeVisible()
		await expect
			.element(screen.getByRole('button', { name: 'start cooking' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('link', { name: 'go shopping' }))
			.not.toBeInTheDocument()
	})

	test('removes a recipe once however often it is asked, so undo has its groceries', async () => {
		homeHas({ plans: [{ ...chili, plannedAt: new Date(2026, 9, 1) }] })

		const gone = { lines: [{ id: 'onion' }] }
		let resolve: (value: { groceries: typeof gone }) => void = () => undefined

		const promise = new Promise<{ groceries: typeof gone }>((done) => {
			resolve = done
		})

		home.dropPlan.mockReset().mockReturnValueOnce(promise)
		home.dropPlan.mockResolvedValue(null)
		home.planCook.mockReset().mockResolvedValue({})

		const { screen } = await renderRoute({ path: '/', session })
		const remove = screen.getByRole('button', { name: 'no, remove it' })

		await remove.click()
		await remove.click()
		resolve({ groceries: gone })
		await screen.getByRole('button', { name: 'undo' }).click()
		await expect.poll(() => home.planCook.mock.calls).toHaveLength(1)
		expect(home.planCook.mock.calls[0]?.[0].data.groceries).toEqual(gone)
		expect(home.dropPlan).toHaveBeenCalledTimes(1)
	})

	test('removes a recipe for good while its start waits for the groceries', async () => {
		homeHas({
			plans: [chili],
			groceries: [
				line('1 onion', {
					checkedAt: new Date(),
					recipes: [{ id: 'chili', title: 'green chili', made: true }],
				}),
			],
		})
		home.startCook.mockClear()
		home.dropPlan.mockReset().mockResolvedValue(null)
		let resolve: () => void = () => undefined

		const tick = new Promise<void>((done) => {
			resolve = done
		})

		void inTurn(() => tick)

		const { screen } = await renderRoute({ path: '/', session })

		await screen.getByRole('button', { name: 'start cooking' }).click()
		await screen.getByRole('button', { name: 'green chili options' }).click()
		await page.getByRole('menuitem', { name: 'remove' }).click()
		await new Promise((done) => setTimeout(done, 200))
		resolve()

		await expect.poll(() => home.startCook.mock.calls).toHaveLength(1)
		await expect.poll(() => home.dropPlan.mock.calls).toHaveLength(1)
		// The removal lands last, so it's the one that holds.
		expect(home.dropPlan.mock.invocationCallOrder[0]).toBeGreaterThan(
			home.startCook.mock.invocationCallOrder[0] ?? Infinity,
		)
	})

	test('removes a recipe only once its groceries have landed', async () => {
		homeHas({ plans: [{ ...chili, plannedAt: new Date(2026, 9, 1) }] })
		home.dropPlan.mockReset().mockResolvedValue(null)
		let resolve: () => void = () => undefined

		const adding = new Promise<void>((done) => {
			resolve = done
		})

		void inTurn(() => adding)

		const { screen } = await renderRoute({ path: '/', session })

		await screen.getByRole('button', { name: 'no, remove it' }).click()
		await new Promise((done) => setTimeout(done, 200))
		expect(home.dropPlan).not.toHaveBeenCalled()
		resolve()
		await expect.poll(() => home.dropPlan.mock.calls).toHaveLength(1)
	})

	test('puts food running out on the list at a tap', async () => {
		homeHas({ restock: [{ name: 'milk', brand: 'Oatly', level: 'low' }] })

		const { screen } = await renderRoute({ path: '/', session })

		await screen
			.getByRole('button', {
				name: isPhone() ? 'milk on your list' : 'add milk to your list',
			})
			.click()
		await expect
			.poll(() => home.addGroceries.mock.calls[0]?.[0])
			.toEqual({
				data: [{ id: expect.any(String), text: 'milk', brand: 'Oatly' }],
			})
	})

	test('changes the line another page added first, not its own', async () => {
		homeHas({ restock: [{ name: 'milk', brand: null, level: 'low' }] })
		home.setGroceryChecked.mockReset().mockResolvedValue(null)
		home.deleteGrocery.mockReset().mockResolvedValue(null)

		const { screen } = await renderRoute({ path: '/', session })

		const add = screen.getByRole('button', {
			name: isPhone() ? 'milk on your list' : 'add milk to your list',
		})

		await expect.element(add).toBeVisible()

		// The shop's page had it on its way: the server keeps that line.
		let resolve: () => void = () => undefined

		const adding = new Promise<void>((done) => {
			resolve = done
		})

		void inTurn(() => adding)
		home.groceries.mockResolvedValue([line('milk', { id: 'theirs' })])

		await add.click()

		// On a phone the row takes it off again; wide, it is ticked.
		if (isPhone()) await add.click()
		else await screen.getByRole('checkbox', { name: 'milk' }).click()
		home.setGroceryChecked.mockImplementation(async () => {
			home.groceries.mockResolvedValue([
				line('milk', { id: 'theirs', checkedAt: new Date() }),
			])

			return null
		})
		resolve()

		const changed = isPhone() ? home.deleteGrocery : home.setGroceryChecked

		await expect.poll(() => changed.mock.calls[0]?.[0].data.id).toBe('theirs')

		if (isPhone()) return
		// Read again under that line's id, it stays to be unticked.
		await expect
			.poll(() => document.getElementById('home-tick-theirs'))
			.toBeTruthy()
		await expect
			.element(screen.getByRole('checkbox', { name: 'milk' }))
			.toBeChecked()
	})

	test('offers ways to choose a dinner when nothing is under way', async () => {
		offersDinners()

		const { screen } = await renderRoute({ path: '/', session })

		await expect
			.element(screen.getByRole('button', { name: 'find a recipe' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('link', { name: /green curry/ }))
			.toBeVisible()
		await expectPageScreenshot(screen.container, 'home')
	})

	test('changes the dinners by reason, and searches a country at a tap', async () => {
		offersDinners()

		const { screen } = await renderRoute({ path: '/', session })

		// Another reason, other dinners.
		await screen.getByRole('button', { name: 'quick', exact: true }).click()
		await expect
			.element(screen.getByRole('link', { name: /chicken stir fry/ }))
			.toHaveAttribute('href', '/recipes/stir-fry')
		await expect
			.element(screen.getByRole('link', { name: /green curry/ }))
			.not.toBeInTheDocument()

		// A country opens the search on every recipe from there.
		await screen.getByRole('button', { name: 'thai' }).click()
		await expect
			.element(screen.getByRole('dialog', { name: 'find a recipe' }))
			.toBeVisible()
		await expect
			.poll(() => server.search.mock.calls[0]?.[0])
			.toMatchObject({ data: { q: '', picks: { cuisine: ['thai'] } } })
	})

	test('starts reading a recipe at the touch, before the tap lands', async () => {
		server.popular.mockResolvedValue({
			results: [found('dal', 'red lentil dal')],
		})

		const { screen } = await renderRoute({ path: '/', session })

		await openSearch(screen)

		const row = screen.getByRole('option', { name: /red lentil dal/ })

		await expect.element(row).toBeVisible()
		row
			.element()
			.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
		await expect
			.poll(() => server.recipe.mock.calls[0]?.[0])
			.toEqual({ data: { id: 'dal' } })
	})

	test('goes on as the list is scrolled, with no button to press', async () => {
		server.popular.mockResolvedValue({
			results: Array.from({ length: 30 }, (_, index) =>
				found(`popular-${index}`, `popular recipe ${index}`),
			),
		})

		const { screen } = await renderRoute({ path: '/', session })

		await openSearch(screen)

		const rows = () =>
			screen.getByRole('option', { name: /popular recipe/ }).all().length

		await expect.poll(rows).toBeGreaterThan(0)
		const first = rows()

		await expect
			.element(screen.getByRole('button', { name: 'show more recipes' }))
			.not.toBeInTheDocument()
		screen.getByText('more recipes…').element().scrollIntoView()
		await expect.poll(rows).toBeGreaterThan(first)
	})

	test('stops going on by itself after a while, and asks', async () => {
		server.popular.mockResolvedValue({
			results: Array.from({ length: 100 }, (_, index) =>
				found(`popular-${index}`, `popular recipe ${index}`),
			),
		})

		const { screen } = await renderRoute({ path: '/', session })

		await openSearch(screen)

		const rows = () =>
			screen.getByRole('option', { name: /popular recipe/ }).all().length

		await expect.poll(rows).toBeGreaterThan(0)

		// Scrolled to the end again and again, it stops at sixty and asks.
		for (let batch = 0; batch < 6; batch++) {
			if (!screen.getByText('more recipes…').query()) break

			// Scrolled again on each look, since a slow machine can miss one.
			await expect
				.poll(
					() => {
						screen.getByText('more recipes…').query()?.scrollIntoView()

						return rows()
					},
					{ timeout: 15_000 },
				)
				.toBeGreaterThan(12 * (batch + 1) - 1)
		}

		await expect.poll(rows).toBe(60)
		await screen.getByRole('button', { name: 'show more recipes' }).click()
		await expect.poll(rows).toBe(72)
	})
})
