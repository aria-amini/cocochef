import { inTurn } from '@cocochef/shared/groceries/in-turn'
import { idleHome as idle } from '@tests/support/fixtures/home-now'
import { renderRoute } from '@tests/support/render/route'
import { expectPageScreenshot } from '@tests/support/screenshot'
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from 'vite-plus/test'
import { page } from 'vite-plus/test/browser'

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
}))

const pantry = vi.hoisted(() => {
	const items: { id: string; name: string; level: string }[] = []

	return { items, create: vi.fn() }
})

const server = vi.hoisted(() => ({
	search: vi.fn(),
	popular: vi.fn(),
	recipe: vi.fn(),
	dinners: vi.fn(),
	more: vi.fn(),
	using: vi.fn(),
}))

vi.mock('@/lib/home/server', () => ({
	homeNow: home.now,
}))

// Nothing in progress unless a test says so.
vi.mock('@/lib/cooking/server', () => ({
	getCooking: async () => null,
	listCooked: async () => [],
	startCook: vi.fn(async () => ({ putAway: 0 })),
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
	joinGrocery: vi.fn(),
	renameGrocery: vi.fn(),
	deleteGrocery: home.deleteGrocery,
	clearCheckedGroceries: vi.fn(),
	clearGroceries: vi.fn(),
	restoreCart: vi.fn(),
	leaveGrocery: vi.fn(),
}))

vi.mock('@/lib/pantry/server', async (importOriginal) => ({
	...(await importOriginal<object>()),
	pantryOnHand: async () => [],
	listPantry: async () => [...pantry.items],
	createPantryItems: pantry.create,
}))

vi.mock('@/lib/discover/server', () => ({
	dinnerRows: server.dinners,
	searchRecipes: server.search,
	popularRecipes: server.popular,
	dinnersUsing: server.using,
	moreDinners: server.more,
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
			cuisines: [
				{ name: 'southeast asian', sprite: '', count: 3 },
				{
					name: 'thai',
					sprite: '',
					flag: 'th',
					count: 3,
					region: 'southeast asian',
				},
			],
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
		server.more.mockReset().mockResolvedValue({ dishes: [], next: null })
		server.using.mockReset().mockResolvedValue([])
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	test('leads with the recipe being cooked', async () => {
		homeHas({ cooking })

		const { screen } = await renderRoute({ path: '/', session })
		const tonight = screen.getByRole('region', { name: 'your dinners' })

		await expect
			.element(tonight.getByRole('link', { name: 'miso butter pasta' }))
			.toBeVisible()
		await expect.element(tonight.getByText('step 3 of 6')).toBeVisible()
		await expect
			.element(tonight.getByRole('link', { name: 'keep cooking' }))
			.toHaveAttribute('href', '/recipes/pasta#steps')
		await expectPageScreenshot(screen.container, 'home-cooking')
	})

	test('takes a recipe never planned off the stove', async () => {
		homeHas({ cooking })

		const { screen } = await renderRoute({ path: '/', session })

		await screen
			.getByRole('button', { name: 'miso butter pasta options' })
			.click()
		home.dropPlan.mockReset().mockImplementation(async () => {
			homeHas({})

			return null
		})
		await page.getByRole('menuitem', { name: 'remove' }).click()
		await expect
			.element(screen.getByRole('link', { name: 'keep cooking' }))
			.not.toBeInTheDocument()
		expect(home.dropPlan).toHaveBeenCalledWith({ data: { recipeId: 'pasta' } })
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

	test('leads to the list while a planned recipe needs it, then to its page', async () => {
		const onion = line('1 onion', {
			recipes: [{ id: 'chili', title: 'green chili', made: true }],
		})

		homeHas({ plans: [chili], groceries: [onion] })

		const before = await renderRoute({ path: '/', session })

		await expect.element(before.screen.getByText('green chili')).toBeVisible()
		await expect
			.element(before.screen.getByRole('link', { name: /^go to groceries/ }))
			.toHaveAttribute('href', '/groceries')
		await expectPageScreenshot(before.screen.container, 'home-shopping')
		await before.screen.unmount()

		homeHas({
			plans: [chili],
			groceries: [{ ...onion, checkedAt: new Date() }],
		})

		const { screen } = await renderRoute({ path: '/', session })

		await expect
			.element(screen.getByRole('link', { name: /^go to groceries/ }))
			.not.toBeInTheDocument()
		await expect
			.element(screen.getByRole('link', { name: 'go to recipe', exact: true }))
			.toHaveAttribute('href', '/recipes/chili')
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

	test('changes the dinners by reason, and by country or a whole region', async () => {
		offersDinners()
		server.more.mockImplementation(
			async ({ data }: { data: { country?: string } }) => ({
				dishes: data.country
					? [dinner(data.country, `${data.country} noodles`, 30)]
					: [],
				next: null,
			}),
		)

		const { screen } = await renderRoute({ path: '/', session })

		// Another reason, other dinners.
		await screen.getByRole('button', { name: 'quick', exact: true }).click()
		await expect
			.element(screen.getByRole('link', { name: /chicken stir fry/ }))
			.toHaveAttribute('href', '/recipes/stir-fry')
		await expect
			.element(screen.getByRole('link', { name: /green curry/ }))
			.not.toBeInTheDocument()

		await screen.getByRole('button', { name: 'country', exact: true }).click()
		await expect
			.element(screen.getByRole('link', { name: /^thai noodles/ }))
			.toBeVisible()

		await screen.getByRole('button', { name: 'more', exact: true }).click()
		await page.getByRole('button', { name: 'all southeast asian' }).click()
		await expect
			.element(screen.getByRole('link', { name: /^southeast asian noodles/ }))
			.toBeVisible()

		// All of them opens the search on every recipe from there.
		await screen.getByRole('button', { name: 'all', exact: true }).click()
		await expect
			.poll(() => server.search.mock.calls[0]?.[0])
			.toMatchObject({
				data: { q: '', picks: { cuisine: ['southeast asian'] } },
			})
	})

	test('offers to try again when more dinners could not be read', async () => {
		offersDinners()
		server.more.mockRejectedValue(new Error('offline'))

		const { screen } = await renderRoute({ path: '/', session })
		const again = screen.getByRole('button', { name: 'try again' })

		// The query tries a few times itself first.
		await expect.element(again, { timeout: 15_000 }).toBeVisible()
		server.more.mockResolvedValue({
			dishes: [dinner('laksa', 'laksa', 40)],
			next: null,
		})
		await again.click()
		await expect
			.element(screen.getByRole('link', { name: /laksa/ }))
			.toBeVisible()
	})

	test('says when dinners for a food could not be read, and never shows another food’s', async () => {
		offersDinners()
		homeHas({
			foods: ['spinach', 'salmon'].map((name, at) => ({
				id: name,
				name,
				category: 'vegetables',
				spriteKey: null,
				brand: null,
				spoils: true,
				daysLeft: at + 1,
			})),
		})
		server.using.mockResolvedValue([
			{ ...dinner('saag', 'saag paneer', 40), uses: ['spinach'] },
		])

		const { screen } = await renderRoute({ path: '/', session })
		const saag = screen.getByRole('link', { name: /saag paneer/ })

		await screen.getByRole('button', { name: 'use up', exact: true }).click()
		await expect.element(saag).toBeVisible()

		// Neither while the next food's are read, nor once they can't be.
		let fail = () => {}

		server.using.mockImplementation(
			() =>
				new Promise((_, reject) => {
					fail = () => reject(new Error('offline'))
				}),
		)
		await screen.getByRole('button', { name: /^salmon/ }).click()
		await screen.getByRole('button', { name: /^spinach/ }).click()
		await expect.element(saag).not.toBeInTheDocument()

		server.using.mockRejectedValue(new Error('offline'))
		fail()

		const again = screen.getByRole('button', { name: 'try again' })

		await expect.element(again, { timeout: 15_000 }).toBeVisible()
		server.using.mockResolvedValue([
			{ ...dinner('teriyaki', 'teriyaki salmon', 25), uses: ['salmon'] },
		])
		await again.click()
		await expect
			.element(screen.getByRole('link', { name: /teriyaki salmon/ }))
			.toBeVisible()
	})

	test('goes on to more dinners when the first ones are all started', async () => {
		offersDinners()
		homeHas({ plans: [{ ...chili, recipeId: 'curry', title: 'green curry' }] })
		server.more.mockResolvedValue({
			dishes: [dinner('laksa', 'laksa', 40)],
			next: null,
		})

		const { screen } = await renderRoute({ path: '/', session })

		await screen.getByRole('button', { name: 'popular', exact: true }).click()
		await expect
			.element(screen.getByRole('link', { name: /laksa/ }))
			.toBeVisible()
	})

	test('keeps one of a food added twice in a row', async () => {
		offersDinners()
		pantry.items = []
		pantry.create.mockImplementation(
			async ({ data }: { data: { name: string }[] }) => {
				await new Promise((done) => setTimeout(done, 100))

				const made = data.map(({ name }) => ({
					id: crypto.randomUUID(),
					name,
					level: 'plenty',
				}))

				pantry.items = [...pantry.items, ...made]

				return made
			},
		)

		const { screen } = await renderRoute({ path: '/', session })

		await screen.getByRole('button', { name: 'use up', exact: true }).click()

		const box = screen.getByRole('combobox', { name: 'add food to use up' })

		for (let time = 0; time < 2; time++) {
			await box.fill('rice')
			await screen.getByRole('button', { name: 'add', exact: true }).click()
		}

		await expect
			.element(page.getByText('you already have rice'))
			.toBeInTheDocument()
		expect(pantry.items.map((item) => item.name)).toEqual(['rice'])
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
