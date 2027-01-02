import { idleHome } from '@tests/support/fixtures/home-now'
import { getAuthMocks, setMockSession } from '@tests/support/mocks/browser'
import { renderRoute } from '@tests/support/render/route'
import {
	expectIsolatedScreenshot,
	expectPageScreenshot,
	expectPendingScreenshot,
} from '@tests/support/screenshot'
import { phoneOnly } from '@tests/support/viewport'
import { toast } from 'sonner'
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from 'vite-plus/test'
import { page, userEvent } from 'vitest/browser'

import type { getRecipe } from '@/lib/recipes/server'

type Recipe = NonNullable<Awaited<ReturnType<typeof getRecipe>>>

// `hang` keeps the recipe from arriving, so the page stays on its skeleton.
const recipeState: { recipe: Recipe | null; hang?: boolean } = vi.hoisted(
	() => ({ recipe: null }),
)

type RecipeUpdate = Omit<
	Recipe,
	'userId' | 'imageUrl' | 'sourceUrl' | 'createdAt'
> & {
	imageUrl?: string | null | undefined
	sourceUrl?: string | null | undefined
	finalize?: boolean | undefined
}

const updateCalls = vi.hoisted(() => {
	const calls: RecipeUpdate[] = []
	const deleted: string[] = []
	// Whether each delete took the recipe's foods off the list too.
	const withGroceries: (boolean | undefined)[] = []
	const saved: string[] = []
	const exported: (string | undefined)[] = []

	return { calls, deleted, withGroceries, saved, exported }
})

vi.mock('@/lib/recipes/server', () => ({
	deleteRecipes: () => Promise.resolve({ removed: 0 }),
	removeSavedRecipe: async ({ data }: { data: { id: string } }) => {
		updateCalls.deleted.push(data.id)

		if (recipeState.recipe)
			recipeState.recipe = { ...recipeState.recipe, saved: false }

		return { id: data.id }
	},
	listShelf: () =>
		Promise.resolve({ recipes: [], signedIn: true, inProgress: [] }),
	getRecipe: () =>
		recipeState.hang
			? new Promise(() => {})
			: Promise.resolve(recipeState.recipe),
	updateRecipe: async ({ data }: { data: RecipeUpdate }) => {
		updateCalls.calls.push(data)

		if (recipeState.recipe) {
			const { finalize, imageUrl, sourceUrl, ...rest } = data

			Object.assign(recipeState.recipe, rest)

			if (sourceUrl !== undefined) recipeState.recipe.sourceUrl = sourceUrl

			if (imageUrl !== undefined) recipeState.recipe.imageUrl = imageUrl

			if (finalize) recipeState.recipe.finalizedAt = new Date()
		}

		return { id: data.id }
	},
	importRecipes: vi.fn(),
	exportRecipes: async ({ data }: { data: { id?: string } }) => {
		updateCalls.exported.push(data.id)

		return { recipes: [{ title: 'miso butter pasta' }] }
	},
	createRecipe: vi.fn(),
	saveRecipe: async ({ data }: { data: { id: string } }) => {
		updateCalls.saved.push(data.id)

		if (recipeState.recipe)
			recipeState.recipe = { ...recipeState.recipe, saved: true }

		return recipeState.recipe
	},
	deleteRecipe: async ({
		data,
	}: {
		data: { id: string; groceries?: boolean }
	}) => {
		updateCalls.deleted.push(data.id)
		updateCalls.withGroceries.push(data.groceries)

		if (recipeState.recipe && !recipeState.recipe.owned)
			recipeState.recipe = {
				...recipeState.recipe,
				saved: false,
			}
	},
}))

type GroceryInput = {
	id?: string
	text: string
	recipeIds?: string[]
}

const groceryCalls = vi.hoisted(() => {
	const calls: GroceryInput[][] = []

	return calls
})

type WaitingGrocery = {
	id?: string
	text: string
	checkedAt: Date | null
	recipes?: { id: string; title: string; made?: boolean }[]
}

const groceryWaiting = vi.hoisted(() => {
	const items: WaitingGrocery[] = []

	return { count: 0, items, broken: false }
})

// Server answers held until a test lets them go.
type Gate = {
	// A step's tick on its way.
	tick?: Promise<void>
	pantry?: Promise<void>
	finish?: Promise<void>
	inProgress?: Promise<void>
	// A line coming off the grocery list.
	remove?: Promise<void>
}

const gate: { now: Gate } = vi.hoisted(() => ({ now: {} }))

type KeptFood = {
	// How many, when the cook counts them.
	quantity?: number
	id: string
	name: string
	level: 'plenty' | 'low' | 'out'
	stale: boolean
	spoils: boolean
	confirmedAt: Date
}

const pantryState = vi.hoisted(() => {
	const items: KeptFood[] = []
	// Foods said to be home from their mark, as typed in the recipe.
	const marked: string[] = []
	const levels: { id: string; level: string; list?: boolean | undefined }[] = []

	// The kitchen can't be read.
	return { items, marked, levels, broken: false }
})

const kept = (
	name: string,
	level: KeptFood['level'] = 'plenty',
	stale = false,
): KeptFood => ({
	id: name,
	name,
	level,
	stale,
	spoils: false,
	confirmedAt: new Date('2026-03-02T12:00:00Z'),
})

// A published recipe moves to its public page; these tests check only the
// address, so that page's loader answers here rather than asking a server.
vi.mock('@/lib/sharing/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/sharing/server')>()),
	readRecipeAt: async () => null,
	readWebRecipe: async () => ({
		id: 'recipe-1',
		title: 'miso butter pasta',
		imageUrl: null,
		sourceUrl: null,
		sourceNotes: null,
		servings: null,
		totalMinutes: null,
		prepMinutes: null,
		ratingValue: null,
		ratingCount: null,
		commentCount: null,
		ingredients: ['pasta'],
		steps: ['boil'],
		publisher: { handle: 'example', displayName: 'Example' },
	}),
}))

vi.mock('@/lib/pantry/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/pantry/server')>()),
	// Copies, as the server sends, so a change shows up after a refetch.
	pantryOnHand: async () => {
		await gate.now.pantry

		if (pantryState.broken) throw new Error('pantry unavailable')

		return [...pantryState.items]
	},
	listPantry: () => Promise.resolve([]),
	setPantryItemLevel: ({
		data,
	}: {
		data: { id: string; level: KeptFood['level']; list?: boolean }
	}) => {
		pantryState.levels.push({ id: data.id, level: data.level, list: data.list })
		pantryState.items = pantryState.items.map((item) =>
			item.id === data.id
				? // Food that spoils goes by when it was bought, which this leaves.
					{ ...item, level: data.level, stale: item.stale && item.spoils }
				: item,
		)

		return Promise.resolve({ item: null, listed: false })
	},
	restorePantryItem: ({ data }: { data: KeptFood }) => {
		pantryState.items = pantryState.items.map((item) =>
			item.id === data.id ? { ...item, ...data } : item,
		)

		return Promise.resolve(null)
	},
	keepPantryItem: ({ data }: { data: { id: string } }) => {
		pantryState.items = pantryState.items.map((item) =>
			item.id === data.id ? { ...item, stale: false } : item,
		)

		return Promise.resolve(null)
	},
	haveFood: ({ data }: { data: { text: string } }) => {
		pantryState.marked.push(data.text)
		pantryState.items = [...pantryState.items, kept(data.text)]

		return Promise.resolve({ addedIds: [data.text], restockedIds: [] })
	},
	deletePantryItem: ({ data }: { data: { id: string } }) => {
		pantryState.items = pantryState.items.filter((item) => item.id !== data.id)

		return Promise.resolve({ id: data.id })
	},
}))

// What's in progress: each recipe's skips, what's on the stove with its ticks,
// and the ones cooked.
const planState = vi.hoisted(() => {
	const plans = new Map<string, { skipped: string[]; plannedAt: Date }>()
	const stove = new Map<string, { active: boolean; checked: string[] }>()
	const cooked: string[] = []
	// The lines the last cook said it used up straight from the cart.
	const fromCart: string[] = []
	// The pantry's food it said it used up.
	const usedUp: string[] = []

	return { plans, stove, cooked, fromCart, usedUp }
})

vi.mock('@/lib/cooking/server', () => ({
	getCooking: async ({ data }: { data: { recipeId: string } }) =>
		planState.stove.get(data.recipeId) ?? null,
	listCooked: async () => [],
	startCook: async ({ data }: { data: { recipeId: string } }) => {
		planState.stove.set(data.recipeId, { active: true, checked: [] })

		if (!planState.plans.has(data.recipeId))
			planState.plans.set(data.recipeId, { skipped: [], plannedAt: new Date() })

		return { putAway: 0 }
	},
	updateCooking: async ({
		data,
	}: {
		data: { recipeId: string; action: string; item?: string; done?: boolean }
	}) => {
		await gate.now.tick
		const { recipeId, action, item, done } = data
		const checked = new Set(planState.stove.get(recipeId)?.checked)

		if (item && done) checked.add(item)
		else if (item) checked.delete(item)

		const now = { active: action !== 'pause', checked: [...checked] }

		planState.stove.set(recipeId, now)

		return now
	},
	getPlan: ({ data }: { data: { recipeId: string } }) =>
		Promise.resolve(planState.plans.get(data.recipeId) ?? null),
	planCook: async ({
		data,
	}: {
		data: { recipeId: string; skipped: string[]; plannedAt?: Date }
	}) => {
		const plan = {
			skipped: data.skipped,
			plannedAt: data.plannedAt ?? new Date(),
		}

		planState.plans.set(data.recipeId, plan)

		return plan
	},
	dropPlan: ({ data }: { data: { recipeId: string } }) => {
		const plan = planState.plans.get(data.recipeId) ?? null

		planState.plans.delete(data.recipeId)
		planState.stove.delete(data.recipeId)

		return Promise.resolve(plan)
	},
	finishCook: async ({
		data,
	}: {
		data: { recipeId: string; usedUp: string[]; fromCart?: string[] }
	}) => {
		await gate.now.finish
		const plan = planState.plans.get(data.recipeId) ?? null

		planState.plans.delete(data.recipeId)
		planState.stove.delete(data.recipeId)
		planState.cooked.push(data.recipeId)
		planState.fromCart = data.fromCart ?? []
		planState.usedUp = data.usedUp

		return { plan, items: [] }
	},
	unfinishCook: () => Promise.resolve(),
	listInProgress: async () => {
		await gate.now.inProgress

		return []
	},
}))

// Home, where a finished cook lands, with nothing going on.
vi.mock('@/lib/home/server', () => ({ homeNow: async () => idleHome }))

vi.mock('@/lib/discover/server', () => ({
	dinnerRows: async () => ({ uses: null, quick: [], popular: [] }),
	dinnersUsing: async () => [],
	moreDinners: async () => ({ dishes: [], next: null }),
	searchRecipes: vi.fn(),
	popularRecipes: async () => [],
}))

type Screen = {
	getByRole: typeof page.getByRole
	getByText: typeof page.getByText
}

// The box that says an ingredient is here, by its line.
const have = (screen: Screen, line: string) =>
	screen.getByRole('checkbox', { name: `have ${line}`, exact: true })

// A tap once what's next has docked at the bottom, as it does when the page
// scrolls to what's tapped.
async function tap(target: ReturnType<typeof page.getByRole>) {
	await expect.element(target).toBeVisible()
	target.element().scrollIntoView({ block: 'center' })
	await new Promise((done) => setTimeout(done, 300))
	await target.click()
}

// The groups the ingredients are in while they're shopped for.
function groups() {
	const found: Record<string, string[]> = {}
	let lines: string[] = []

	for (const row of document.querySelectorAll(
		'table[aria-label="ingredients"] tr',
	)) {
		const heading = row.querySelector('th')

		// A line's words, without the button at its end.
		if (heading) found[heading.textContent] = lines = []
		else lines.push(row.querySelector('td > div > *')?.textContent ?? '')
	}

	return found
}

// The recipe is one the cook has picked, so its food can go on the list.
const picked = () =>
	planState.plans.set('recipe-1', { skipped: [], plannedAt: new Date() })

const onTheStove = () => {
	picked()
	planState.stove.set('recipe-1', { active: true, checked: [] })
}

// A line on the list for the recipe, still to buy.
const ribs = () => ({
	id: 'ribs',
	text: '2 lb short ribs',
	checkedAt: null,
	recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
})

// The button that puts what isn't here on the grocery list, saying how much.
const addButton = (screen: Screen) =>
	screen.getByRole('button', { name: /to groceries$/ })

const lookOver = () => page.getByRole('dialog', { name: 'add to groceries' })

vi.mock('@/lib/groceries/server', () => ({
	getMyGroceryShare: async () => null,
	shareGroceries: vi.fn(),
	stopSharingGroceries: vi.fn(),
	readGroceriesAt: async () => null,
	// Each line with the recipes it is for, as the server sends it.
	listGroceries: () =>
		Promise.resolve(
			groceryWaiting.items.map((item) => ({ recipes: [], ...item })),
		),
	countWaitingGroceries: () => Promise.resolve(groceryWaiting.count),
	addGroceries: ({ data }: { data: GroceryInput[] }) => {
		if (groceryWaiting.broken) return Promise.reject(new Error('offline'))
		groceryCalls.push(data)
		groceryWaiting.items = [
			...groceryWaiting.items,
			...data.map((line, index) => ({
				id: line.id ?? `added-${groceryCalls.length}-${index}`,
				text: line.text,
				checkedAt: null,
				recipes: (line.recipeIds ?? []).map((id) => ({ id, title: '' })),
			})),
		]

		return Promise.resolve(data)
	},
	setGroceryChecked: ({ data }: { data: { id: string; checked: boolean } }) => {
		groceryWaiting.items = groceryWaiting.items.map((item) =>
			item.id === data.id
				? { ...item, checkedAt: data.checked ? new Date() : null }
				: item,
		)

		return Promise.resolve(null)
	},
	renameGrocery: ({ data }: { data: { id: string; text: string } }) => {
		groceryWaiting.items = groceryWaiting.items.map((item) =>
			item.id === data.id ? { ...item, text: data.text } : item,
		)

		return Promise.resolve(null)
	},
	deleteGrocery: async ({ data }: { data: { id?: string } }) => {
		await gate.now.remove

		if (!data.id) throw new Error('no grocery to delete')
		groceryWaiting.items = groceryWaiting.items.filter(
			(item) => item.id !== data.id,
		)

		return true
	},
	joinGrocery: ({
		data,
	}: {
		data: { id: string; text: string; recipeIds: string[] }
	}) => {
		if (groceryWaiting.broken) return Promise.reject(new Error('offline'))
		groceryCalls.push([{ text: data.text, recipeIds: data.recipeIds }])
		groceryWaiting.items = groceryWaiting.items.map((item) =>
			item.id === data.id
				? {
						...item,
						text: data.text,
						recipes: [
							...(item.recipes ?? []),
							...data.recipeIds.map((id) => ({ id, title: '' })),
						],
					}
				: item,
		)

		return Promise.resolve(null)
	},
	leaveGrocery: ({ data }: { data: { id: string; text: string } }) => {
		groceryWaiting.items = groceryWaiting.items.map((item) =>
			item.id === data.id ? { ...item, text: data.text } : item,
		)

		return Promise.resolve(null)
	},
	clearCheckedGroceries: vi.fn(),
	clearGroceries: vi.fn(),
	restoreCart: vi.fn(),
	setGroceryBrand: vi.fn(),
	recipeLinesGoing: ({ data }: { data: { recipeId: string } }) =>
		Promise.resolve(
			groceryWaiting.items.filter((item) =>
				item.recipes?.some((recipe) => recipe.id === data.recipeId),
			).length,
		),
}))

vi.mock('@/lib/s3', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/s3')>()),
	getRecipePhotoUploadUrl: () =>
		Promise.resolve({
			key: 'recipes/user-1-photo',
			url: 'https://storage.test/upload',
		}),
}))

const session = {
	user: { id: 'user-1', name: 'Test User', email: 'test@example.com' },
	session: { id: 'session-1', token: 'token' },
}

function fillRecipe() {
	if (!recipeState.recipe) throw new Error('recipe was not seeded')
	Object.assign(recipeState.recipe, {
		sourceUrl: 'https://example.com/pasta',
		servings: 4,
		totalMinutes: 25,
		ratingValue: 4.86,
		ratingCount: 1204,
		commentCount: 337,
		ingredients: ['200g pasta', '2 tbsp miso', '3 tbsp butter', '1 lemon'],
		steps: [
			'Prep',
			'- Zest the lemon',
			'- Soften the butter',
			'Simmer the pasta until just done',
			'Stir in the miso and butter',
		],
	})
}

// A promise let go of by hand, to hold a server's answer.
function held() {
	let resolve = () => {}

	const promise = new Promise<void>((done) => {
		resolve = done
	})

	return { promise, resolve }
}

// The recipe's own actions open from its "⋯" menu.
const fromMenu = async (
	screen: { getByRole: typeof page.getByRole },
	name: string | RegExp,
) => {
	await screen.getByRole('button', { name: 'recipe options' }).click()
	await page.getByRole('menuitem', { name }).click()
}

// The editor, for one's own recipe or a copy of someone else's.
const openEditor = (screen: { getByRole: typeof page.getByRole }) =>
	fromMenu(screen, /^edit/)

describe('recipe detail', () => {
	beforeEach(() => {
		// No kitchen unless a test stocks one.
		pantryState.items = []
		pantryState.marked.length = 0
		groceryWaiting.items = []
		groceryWaiting.broken = false
		groceryCalls.length = 0
		planState.plans.clear()
		planState.stove.clear()
		planState.cooked.length = 0
		gate.now = {}
		recipeState.hang = false
		updateCalls.calls.length = 0
		updateCalls.deleted.length = 0
		updateCalls.withGroceries.length = 0
		updateCalls.saved.length = 0
		sessionStorage.removeItem('after-sign-in')
		updateCalls.exported.length = 0
		recipeState.recipe = {
			id: 'recipe-1',
			visibility: null,
			authorName: null,
			originalAuthorName: null,
			userId: 'user-1',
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
			publicPath: null,
			savedAt: new Date(),
			saved: true,
			owned: true,
			ingredients: [],
			ingredientCategories: {},
			steps: [],
		}
	})

	test('leaves a private recipe unmarked', async () => {
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		await expect
			.element(screen.getByText('saved recipe', { exact: true }))
			.not.toBeInTheDocument()
		await expect
			.element(screen.getByText(/^(private|public) recipe$/))
			.not.toBeInTheDocument()
	})

	phoneOnly(
		'keeps the tab bar on a phone and opens the shelf from another tab',
		async () => {
			const { screen, router } = await renderRoute({
				path: '/recipes/recipe-1',
				session,
			})

			const nav = screen.getByRole('navigation', { name: 'Primary' })

			await expect
				.element(nav.getByRole('link', { name: 'recipes' }))
				.toHaveAttribute('aria-current', 'page')
			await expect
				.element(
					screen
						.getByRole('main')
						.getByRole('link', { name: 'back to recipes' }),
				)
				.toBeVisible()

			await nav.getByRole('link', { name: 'pantry' }).click()
			// The pantry loads on first visit, which can be slow when cold.
			await expect
				.element(screen.getByRole('heading', { name: 'pantry', level: 1 }), {
					timeout: 10_000,
				})
				.toBeInTheDocument()

			// The tab always leads to the shelf, not back to the last recipe.
			await nav.getByRole('link', { name: 'recipes' }).click()
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe('/recipes'),
			)
		},
	)

	test('renders content and separate empty states', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200g pasta', '1 tbsp miso']
		recipeState.recipe.steps = ['boil the pasta', 'stir in the miso']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await expect.element(screen.getByText('200g pasta')).toBeVisible()
		await expect.element(screen.getByText('boil the pasta')).toBeVisible()
	})

	test('fills the width of the page even when the recipe is short', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['Salt']
		recipeState.recipe.steps = []
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		await expect.element(screen.getByText('Salt')).toBeVisible()

		const main = document.querySelector('main')

		if (!main) throw new Error('main missing')
		expect(
			Math.abs(main.getBoundingClientRect().right - window.innerWidth),
		).toBeLessThan(1)
	})

	test('nests sub-steps under their step, each to tick', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['1 onion']
		recipeState.recipe.steps = [
			'Prep',
			'- Chop the onion',
			'- Wash the pot',
			'Simmer',
		]
		onTheStove()

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await expect.element(screen.getByText('Chop the onion')).toBeVisible()

		await expect
			.element(
				screen.getByRole('checkbox', { name: 'step 1.1: Chop the onion' }),
			)
			.toBeVisible()
		await expect
			.element(screen.getByRole('checkbox', { name: 'step 1.2: Wash the pot' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('checkbox', { name: 'step 2: Simmer' }))
			.toBeVisible()
		// The step itself has no box, only its name.
		expect(
			screen.getByRole('checkbox', { name: /^step/ }).elements(),
		).toHaveLength(3)
		await expect
			.element(screen.getByText('Prep', { exact: true }))
			.toBeVisible()
	})

	// Ingredients sit beside the steps on a wide page and above them on a phone.
	test('captures the recipe reader', async () => {
		fillRecipe()
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect.element(screen.getByText(/Simmer/)).toBeVisible()
		// What the page it came from says its readers thought of it.
		await expect
			.element(screen.getByLabelText('rated 4.9 by 1204'))
			.toBeVisible()
		// Under it, the page it came from; its comments aren't counted.
		await expect
			.element(screen.getByRole('link', { name: 'example.com' }))
			.toHaveAttribute('href', 'https://example.com/pasta')
		await expect
			.element(screen.getByText('337 comments'))
			.not.toBeInTheDocument()
		await expectPageScreenshot(screen.container, 'recipe-reader', {
			fullHeight: true,
		})
	})

	test('says what the recipe takes in a card under its title', async () => {
		fillRecipe()
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		const card = screen.getByRole('region', { name: 'what it takes' })

		await expect.element(card.getByText('25m', { exact: true })).toBeVisible()
		await expect.element(card.getByText('all hands on')).toBeVisible()
		await expect.element(card.getByText('2 meals')).toBeVisible()
	})

	test('opens the photo to the whole screen and closes it again', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.imageUrl = '/sprites/pantry/apple.png'

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await screen
			.getByRole('button', {
				name: 'see the photo of miso butter pasta full screen',
			})
			.click()

		const dialog = page.getByRole('dialog', { name: 'miso butter pasta' })

		await expect.element(dialog).toBeVisible()
		await page.getByRole('button', { name: 'close the photo' }).click()
		await expect.element(dialog).not.toBeInTheDocument()
	})

	test('words the way back by where the recipe was opened from', async () => {
		const { screen, router } = await renderRoute({ path: '/recipes', session })

		const open = (state: { foundBy?: string }) =>
			router.navigate({
				to: '/recipes/$recipeId',
				params: { recipeId: 'recipe-1' },
				state,
			})

		await open({})
		await expect
			.element(screen.getByRole('link', { name: 'back to recipes' }))
			.toBeVisible()

		// From a search on home, it goes back to that search's results.
		await router.navigate({ to: '/recipes' })
		await open({ foundBy: 'miso' })
		await expect
			.element(screen.getByRole('button', { name: 'back to results' }))
			.toBeVisible()

		// From home with nothing typed, it goes back to home.
		await router.navigate({ to: '/recipes' })
		await open({ foundBy: '' })
		await expect
			.element(screen.getByRole('button', { name: 'back', exact: true }))
			.toBeVisible()
	})

	test('offers a signed-out reader to make it, after making an account', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '1 tbsp miso']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1' })
		const asked = page.getByRole('dialog', { name: 'create an account' })

		await screen.getByRole('button', { name: 'start cooking' }).click()
		await expect.element(asked).toBeVisible()
		await userEvent.keyboard('{Escape}')
		await expect.element(asked).not.toBeInTheDocument()
		// What's home is kept by an account too.
		await have(screen, '1 tbsp miso').click()
		await expect.element(asked).toBeVisible()
	})

	test('says which food is here, and counts the rest for the list', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'2 cloves garlic, minced',
			'1 cup milk',
			'1 lb salmon',
			'2 lb short ribs',
			'1 lb shrimp',
			'1 ripe avocado',
			'1 cup water',
		]
		groceryWaiting.items = [
			{
				id: 'ribs',
				text: '2 lb short ribs',
				checkedAt: null,
				recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
			},
			{
				id: 'shrimp',
				text: '1 lb shrimp',
				checkedAt: new Date(),
				recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
			},
		]
		pantryState.items = [
			kept('garlic'),
			kept('milk', 'low'),
			kept('salmon', 'plenty', true),
		]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		// The avocado, and salmon not seen in a while. The ribs are on the list.
		await expect
			.element(addButton(screen))
			.toHaveTextContent('add 2 more to groceries')
		await expect.element(have(screen, '2 cloves garlic, minced')).toBeChecked()
		await expect.element(have(screen, '1 lb salmon')).not.toBeChecked()
		// In the cart is as good as home, and water is never bought.
		expect(groups()).toEqual({
			'to buy': ['1 lb salmon', '2 lb short ribs', '1 ripe avocado'],
			'already have': [
				'2 cloves garlic, minced',
				'1 cup milk',
				'1 lb shrimp',
				'1 cup water',
			],
		})
		expect(have(screen, '1 cup water').query()).toBeNull()
	})

	test('puts what is missing on the list in the amount asked, and undo takes it back', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs', '1 tbsp miso']
		pantryState.items = [kept('salt')]
		picked()

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await expect
			.element(addButton(screen))
			.toHaveTextContent('add 2 to groceries')
		await addButton(screen).click()
		await lookOver().getByRole('button', { name: 'add 2 foods' }).click()

		// In the amount asked, for this recipe, which is now in progress.
		await expect
			.poll(() =>
				groceryCalls.flat().map((line) => [line.text, line.recipeIds]),
			)
			.toEqual([
				['2 lb short ribs', ['recipe-1']],
				['1 bottle miso', ['recipe-1']],
			])
		await expect
			.element(screen.getByText('shopping · 0 of 2 got').first())
			.toBeVisible()
		expect(planState.plans.get('recipe-1')?.skipped).toEqual([])

		await page.getByRole('button', { name: 'undo' }).click()
		await expect.poll(() => groceryWaiting.items).toEqual([])
		// Still one they've picked.
		expect(planState.plans.has('recipe-1')).toBe(true)
	})

	test('undoes an add from the grocery page too', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs']
		pantryState.items = [kept('salt')]
		picked()

		const { screen, router } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await addButton(screen).click()
		await lookOver().getByRole('button', { name: 'add 1 food' }).click()
		await expect
			.element(page.getByRole('button', { name: 'undo' }))
			.toBeVisible()
		await router.navigate({ to: '/groceries' })
		await expect
			.element(screen.getByRole('heading', { name: '1 to buy' }))
			.toBeVisible()
		await page.getByRole('button', { name: 'undo' }).click()
		await expect
			.element(screen.getByRole('heading', { name: 'nothing to buy' }))
			.toBeVisible()
	})

	test('shows food just added to a shared line on the grocery page', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs', '1 tbsp miso']
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [
			{
				id: 'ribs',
				text: '2 lb short ribs',
				checkedAt: null,
				recipes: [{ id: 'recipe-2', title: 'stew' }],
			},
		]
		const slow = held()

		gate.now.inProgress = slow.promise
		picked()

		const { screen, router } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await addButton(screen).click()
		await lookOver().getByRole('button', { name: 'add 2 foods' }).click()
		void router.navigate({ to: '/groceries' })
		await new Promise((done) => setTimeout(done, 200))
		slow.resolve()
		// The line that was there, now for both, and the other food.
		await expect
			.element(screen.getByRole('heading', { name: '2 to buy' }))
			.toBeVisible()
	})

	test('adds both of its onions to a line another recipe has', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 onions, diced', '3 onions, sliced']
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [
			{
				id: 'onions',
				text: '1 onion',
				checkedAt: null,
				recipes: [{ id: 'recipe-2', title: 'stew' }],
			},
		]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await addButton(screen).click()
		await lookOver()
			.getByRole('button', { name: /^add \d food/ })
			.click()
		await expect
			.poll(() => groceryWaiting.items.map((item) => item.text))
			.toEqual(['6 onion'])
	})

	test('stops a cook once a step just ticked has landed, and keeps it ticked', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.steps = ['Brown the ribs']
		const slow = held()

		gate.now.tick = slow.promise
		onTheStove()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(screen.getByRole('checkbox', { name: /^step 1/ }))
		await screen.getByRole('button', { name: 'stop cooking' }).first().click()
		await new Promise((done) => setTimeout(done, 200))
		slow.resolve()
		await expect
			.element(screen.getByRole('button', { name: 'start cooking' }).first())
			.toBeVisible()
		await expect
			.poll(() => planState.stove.get('recipe-1'))
			.toEqual({ active: false, checked: ['s0'] })
		// Still one of the dinners.
		expect(planState.plans.has('recipe-1')).toBe(true)
	})

	test('stops a shop, off the dinners until undone', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs']
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [ribs()]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		const stop = screen.getByRole('button', { name: 'stop shopping' }).first()

		await stop.click()
		await expect.poll(() => planState.plans.has('recipe-1')).toBe(false)
		await page.getByRole('button', { name: 'undo' }).click()
		await expect.poll(() => planState.plans.has('recipe-1')).toBe(true)
		await expect.element(stop).toBeVisible()
	})

	test('leaves a food out of the recipe while shopping, and brings it back', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs', '1 bunch cilantro']
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [
			ribs(),
			{ ...ribs(), id: 'cilantro', text: '1 bunch cilantro' },
		]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(screen.getByRole('button', { name: 'not buying cilantro' }))
		await page
			.getByRole('button', { name: 'not using it in this recipe' })
			.click()
		await expect.poll(groups).toEqual({
			'to buy': ['2 lb short ribs'],
			'not using': ['1 bunch cilantro'],
		})
		await expect
			.poll(() => groceryWaiting.items.map((item) => item.id))
			.toEqual(['ribs'])

		await tap(screen.getByRole('button', { name: 'use cilantro after all' }))
		await expect
			.poll(groups)
			.toEqual({ 'to buy': ['2 lb short ribs', '1 bunch cilantro'] })
		await expect.poll(() => groceryWaiting.items).toHaveLength(2)
		expect(planState.plans.get('recipe-1')?.skipped).toEqual([])
	})

	test('keeps a line on the list that another of its foods still needs', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 yellow onions, diced', '1 small onion']
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [{ ...ribs(), id: 'onions', text: '3 onions' }]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(screen.getByRole('button', { name: 'not buying onion' }))
		await page
			.getByRole('button', { name: 'not using it in this recipe' })
			.click()
		await expect
			.poll(() => planState.plans.get('recipe-1')?.skipped)
			.toEqual(['1 small onion'])
		expect(groceryWaiting.items.map((item) => item.id)).toEqual(['onions'])
	})

	test('leaves out both of two foods when the second is asked before the first lands', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs', '1 bunch cilantro']
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [
			ribs(),
			{ ...ribs(), id: 'cilantro', text: '1 bunch cilantro' },
		]
		const slow = held()

		gate.now.remove = slow.promise
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		for (const food of ['short ribs', 'cilantro']) {
			await tap(screen.getByRole('button', { name: `not buying ${food}` }))
			await page
				.getByRole('button', { name: 'not using it in this recipe' })
				.click()
			await expect
				.element(screen.getByRole('button', { name: `use ${food} after all` }))
				.toBeVisible()
		}

		slow.resolve()
		await expect
			.poll(() => planState.plans.get('recipe-1')?.skipped)
			.toEqual(['2 lb short ribs', '1 bunch cilantro'])
	})

	test('keeps what is next in reach once the page scrolls past it', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs']
		recipeState.recipe.steps = Array.from(
			{ length: 40 },
			(_, at) => `Stir ${at}`,
		)
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [ribs()]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		const stops = screen.getByRole('button', { name: 'stop shopping' })

		await expect.element(stops).toBeVisible()
		screen.getByText('Stir 30').element().scrollIntoView({ block: 'center' })
		await expect.poll(() => stops.elements()).toHaveLength(2)
		await expect.element(stops.last()).toBeInViewport()
		stops.first().element().scrollIntoView({ block: 'center' })
		await expect.poll(() => stops.elements()).toHaveLength(1)
	})

	test('says only that an add failed when it did', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs']
		pantryState.items = [kept('salt')]
		groceryWaiting.broken = true
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await addButton(screen).click()
		await lookOver().getByRole('button', { name: 'add 1 food' }).click()
		await expect
			.element(page.getByText("couldn't add those — try again"))
			.toBeVisible()
		await expect.poll(() => planState.plans.has('recipe-1')).toBe(true)
		await new Promise((done) => setTimeout(done, 200))
		await expect.element(page.getByText(/added 1 food/)).not.toBeInTheDocument()
	})

	test('keeps a food left off the list until the recipe is cooked', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs', '½ cup cilantro']
		recipeState.recipe.steps = ['Brown the ribs']
		pantryState.items = [kept('salt')]
		picked()

		const { screen, router } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await addButton(screen).click()
		await lookOver()
			.getByRole('button', { name: 'take cilantro out of your cart' })
			.click()
		await lookOver().getByRole('button', { name: 'add 1 food' }).click()
		await expect
			.poll(() => planState.plans.get('recipe-1')?.skipped)
			.toEqual(['½ cup cilantro'])
		// It isn't asked for again.
		await expect
			.element(screen.getByText('shopping · 0 of 1 got').first())
			.toBeVisible()
		toast.dismiss()

		// Once it's cooking, the shop is over.
		await screen.getByRole('button', { name: 'start cooking' }).first().click()
		await tap(screen.getByRole('checkbox', { name: 'step 1: Brown the ribs' }))
		await expect.element(screen.getByText(/^shopping/)).not.toBeInTheDocument()
		await tap(screen.getByRole('button', { name: 'done cooking' }))
		await expect.poll(() => planState.cooked).toEqual(['recipe-1'])
		await expect.poll(() => router.state.location.pathname).toBe('/')
		expect(planState.plans.has('recipe-1')).toBe(false)
	})

	test('asks before a cook is done with steps left', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['1 cup milk']
		recipeState.recipe.steps = ['Warm the milk', 'Pour it']
		pantryState.items = [kept('milk')]
		onTheStove()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(screen.getByRole('button', { name: 'done cooking' }))

		const asked = page.getByRole('dialog', { name: 'done already?' })

		await expect
			.element(asked.getByText("2 steps aren't ticked off yet."))
			.toBeVisible()
		await asked.getByRole('button', { name: 'not yet' }).click()
		await expect.element(asked).not.toBeInTheDocument()
		expect(planState.cooked).toEqual([])
	})

	test('leaves the rest of a bottle in the cart when a cook is done', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'2 lb short ribs',
			'1 tbsp fish sauce',
			'2 tbsp chopped parsley',
			'1 bunch cilantro',
			'2 tbsp fresh cilantro',
		]
		// With no steps to tick, it's still cooked.
		recipeState.recipe.steps = []
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [
			['ribs', '2 lb short ribs'],
			['sauce', '1 bottle fish sauce'],
			['parsley', '1 bunch parsley'],
			// The spoonful leaves most of the second.
			['cilantro', '2 bunches cilantro'],
		].map(([id = '', text = '']) => ({
			id,
			text,
			checkedAt: new Date(),
			recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
		}))
		onTheStove()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(screen.getByRole('button', { name: 'done cooking' }))
		await expect.poll(() => planState.cooked).toEqual(['recipe-1'])
		expect(planState.fromCart).toEqual(['ribs'])
	})

	test('uses up what a cook took all of, and leaves the rest at home', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'1 avocado',
			'2 cucumbers',
			'2 tbsp cilantro',
		]
		recipeState.recipe.steps = []
		pantryState.items = [
			{ ...kept('avocados'), spoils: true, quantity: 4 },
			{ ...kept('cucumbers'), spoils: true, quantity: 2 },
			{ ...kept('cilantro'), spoils: true },
		]
		onTheStove()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(screen.getByRole('button', { name: 'done cooking' }))
		await expect.poll(() => planState.cooked).toEqual(['recipe-1'])
		expect(planState.usedUp).toEqual([kept('cucumbers').id])
	})

	test('keeps that every food was left off the list', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['½ cup cilantro']
		pantryState.items = [kept('salt')]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await addButton(screen).click()
		await lookOver()
			.getByRole('button', { name: 'take cilantro out of your cart' })
			.click()
		await lookOver().getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => planState.plans.get('recipe-1')?.skipped)
			.toEqual(['½ cup cilantro'])
	})

	test('stays where the cook went when a cook finishes after they leave', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['1 cup milk']
		recipeState.recipe.steps = ['Warm the milk']
		pantryState.items = [kept('milk')]
		const pantry = held()
		const finish = held()
		gate.now = { pantry: pantry.promise, finish: finish.promise }
		onTheStove()

		const { screen, router } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		// Until the pantry is read, there's no saying what to ask about.
		const done = screen.getByRole('button', { name: 'done cooking' })
		await expect.element(done).toBeDisabled()
		pantry.resolve()

		const step = screen.getByRole('checkbox', { name: /Warm the milk/ })

		await tap(step)
		await tap(done)
		// A tick now would put it back on the stove.
		await expect.element(step).toBeDisabled()

		await router.navigate({ to: '/recipes' })
		finish.resolve()
		await expect
			.element(page.getByText('cooked', { exact: true }))
			.toBeVisible()
		expect(router.state.location.pathname).toBe('/recipes')
	})

	test('takes what the cook says of a food over a guess, and plans nothing', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lemons', '1 avocado', '1 cup flour']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		const flour = have(screen, '1 cup flour')

		// Most kitchens have flour, but the cook hasn't said so.
		await expect.element(flour).toBeChecked()
		await tap(flour)
		await expect.element(flour).not.toBeChecked()
		await expect
			.element(addButton(screen).first())
			.toHaveTextContent('add 3 to groceries')
		await tap(flour)
		await expect.element(flour).toBeChecked()
		await expect
			.element(addButton(screen).first())
			.toHaveTextContent('add 2 to groceries')
		expect(planState.plans.has('recipe-1')).toBe(false)
	})

	test('ticks food off while cooking without touching the pantry or the list', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lemons', '1 avocado']
		pantryState.items = [kept('lemons')]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect.element(have(screen, '2 lemons')).toBeChecked()
		await screen.getByRole('button', { name: 'start cooking' }).first().click()

		// A fresh set of ticks, for what's gone in.
		const lemons = screen.getByRole('checkbox', { name: 'use 2 lemons' })

		await expect.element(lemons).not.toBeChecked()
		await tap(lemons)
		await expect
			.poll(() => planState.stove.get('recipe-1')?.checked)
			.toEqual(['i0'])
		await expect.element(lemons).toBeChecked()
		await tap(lemons)
		await expect
			.poll(() => planState.stove.get('recipe-1')?.checked)
			.toEqual([])
		expect(pantryState.items).toEqual([kept('lemons')])
		expect(groceryWaiting.items).toEqual([])
	})

	test('leaves a food out while cooking, so it is not used up', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 cucumbers', '1 avocado']
		pantryState.items = [
			{ ...kept('cucumbers'), spoils: true, quantity: 2 },
			{ ...kept('avocado'), spoils: true, quantity: 1 },
		]
		onTheStove()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(screen.getByRole('button', { name: 'not using avocado' }))
		await expect
			.poll(() => planState.plans.get('recipe-1')?.skipped)
			.toEqual(['1 avocado'])
		await tap(screen.getByRole('button', { name: 'done cooking' }))
		await expect.poll(() => planState.cooked).toEqual(['recipe-1'])
		expect(planState.usedUp).toEqual([kept('cucumbers').id])
	})

	test('puts a food in the pantry once said to be here, and takes it out again', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lemons', '1 avocado']
		pantryState.items = [kept('flour')]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(have(screen, '2 lemons'))
		await expect
			.element(addButton(screen))
			.toHaveTextContent('add 1 to groceries')
		await expect.poll(() => pantryState.marked).toEqual(['2 lemons'])
		await expect.element(have(screen, '2 lemons')).toBeChecked()

		// A slip leaves nothing behind.
		await expect
			.poll(() => pantryState.items.map((item) => item.name))
			.toEqual(['flour', '2 lemons'])
		await tap(have(screen, '2 lemons'))
		await expect
			.poll(() => pantryState.items.map((item) => item.name))
			.toEqual(['flour'])
		await expect.element(have(screen, '2 lemons')).not.toBeChecked()
		expect(groceryCalls).toEqual([])
	})

	test('puts food back as it was before a slip', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lemons']
		const lemons = kept('lemons', 'low')

		pantryState.items = [lemons]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect.element(have(screen, '2 lemons')).toBeChecked()
		await tap(have(screen, '2 lemons'))
		await expect.poll(() => pantryState.items[0]?.level).toBe('out')
		await expect.element(have(screen, '2 lemons')).not.toBeChecked()
		await tap(have(screen, '2 lemons'))
		await expect.poll(() => pantryState.items[0]?.level).toBe('low')
		await expect.element(have(screen, '2 lemons')).toBeChecked()
	})

	test('marks out all that does for a food, and puts it all back', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['1 cup rice']
		pantryState.items = [
			kept('rice'),
			kept('basmati rice', 'low'),
			kept('arborio rice'),
		]
		picked()

		const levels = () => pantryState.items.map((item) => item.level)
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect.element(have(screen, '1 cup rice')).toBeChecked()
		await tap(have(screen, '1 cup rice'))
		await expect.poll(levels).toEqual(['out', 'out', 'plenty'])
		await expect.element(have(screen, '1 cup rice')).not.toBeChecked()
		await tap(have(screen, '1 cup rice'))
		await expect.poll(levels).toEqual(['plenty', 'low', 'plenty'])
		await expect.element(have(screen, '1 cup rice')).toBeChecked()
	})

	test('takes back what was said of food kept too long to trust', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lemons']
		pantryState.items = [{ ...kept('lemons', 'plenty', true), spoils: true }]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(have(screen, '2 lemons'))
		await expect.poll(() => pantryState.items[0]?.stale).toBe(false)
		await expect.element(have(screen, '2 lemons')).toBeChecked()
		await tap(have(screen, '2 lemons'))
		await expect.poll(() => pantryState.items[0]?.level).toBe('out')
		await expect.element(have(screen, '2 lemons')).not.toBeChecked()
	})

	test('marks one food, and not another kind of it', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'1 oz dried porcini mushrooms',
			'1 lb cremini mushrooms',
		]
		pantryState.items = [kept('salt')]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(have(screen, '1 lb cremini mushrooms'))
		await expect.element(have(screen, '1 lb cremini mushrooms')).toBeChecked()
		await expect
			.poll(() => pantryState.marked)
			.toEqual(['1 lb cremini mushrooms'])
		await expect
			.element(have(screen, '1 oz dried porcini mushrooms'))
			.not.toBeChecked()
	})

	test('ticks a food on the list there too', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 lb short ribs']
		pantryState.items = [kept('salt')]
		groceryWaiting.items = [
			{
				id: 'ribs',
				text: '2 lb short ribs',
				checkedAt: null,
				recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
			},
		]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await tap(have(screen, '2 lb short ribs'))
		await expect
			.poll(() => groceryWaiting.items.map((item) => !!item.checkedAt))
			.toEqual([true])
		await expect
			.element(screen.getByRole('button', { name: 'start cooking' }))
			.toBeVisible()
		// Bought, not put away: the pantry has it once the shop is done.
		expect(pantryState.marked).toEqual([])
	})

	test('shows only the recipe when the kitchen cannot be read', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 cloves garlic']
		pantryState.broken = true

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect.element(screen.getByText('2 cloves garlic')).toBeVisible()
		expect(addButton(screen).query()).toBeNull()
		// There's nowhere to say what's home.
		await expect.element(have(screen, '2 cloves garlic')).toBeDisabled()
		pantryState.broken = false
	})

	test('counts a food named in two sections once', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'## cake',
			'1 cup raspberries',
			'## frosting',
			'2 cups raspberries, mashed',
		]
		pantryState.items = [kept('flour')]
		picked()

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect
			.element(addButton(screen))
			.toHaveTextContent('add 1 to groceries')
	})

	test('pictures the foods it knows and leaves the unknown ones empty', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'2 apples',
			'chopped parsley',
			'1 cup chicken broth',
			'mystery ingredient',
		]
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect.element(screen.getByText('2 apples')).toBeVisible()

		const rows = [
			...document.querySelectorAll('table[aria-label="ingredients"] tr'),
		]

		// A photo, or the bowl that stands in for one that doesn't load.
		expect(
			rows.map((row) => [
				row.textContent,
				!!row.querySelector('[aria-hidden] :is(img, svg)'),
			]),
		).toEqual([
			['2 apples', true],
			['chopped parsley', true],
			['1 cup chicken broth', true],
			['mystery ingredient', false],
		])
	})

	test('keeps existing ingredient categories through an edit', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 large eggs']
		recipeState.recipe.ingredientCategories = { '2 large eggs': 'other' }
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		await openEditor(screen)
		await screen.getByLabelText('notes').fill('whisk well')
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				ingredients: ['2 large eggs'],
				ingredientCategories: { '2 large eggs': 'other' },
			})
	})

	test('keeps a published recipe at its readable address', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.publicPath = '/aria-amini/miso-butter-pasta'
		const { router } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect
			.poll(() => router.state.location.pathname)
			.toBe('/aria-amini/miso-butter-pasta')
	})

	test('shows the page a recipe came from', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		Object.assign(recipeState.recipe, {
			sourceUrl: 'https://example.com/pasta',
			forkedFromId: 'shared-1',
		})
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect
			.element(screen.getByRole('link', { name: 'example.com' }))
			.toHaveAttribute('href', 'https://example.com/pasta')
	})

	test('calls a youtube link a video to watch', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.sourceUrl = 'https://www.youtube.com/watch?v=abc'
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await expect
			.element(screen.getByRole('link', { name: 'watch on youtube' }))
			.toHaveAttribute('href', 'https://www.youtube.com/watch?v=abc')
	})

	test('removing the link in the editor takes it off the recipe', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.sourceUrl = 'https://example.com/pasta'
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		await screen.getByRole('button', { name: 'edit original link' }).click()
		await expect
			.element(screen.getByLabelText('original link'))
			.toHaveValue('https://example.com/pasta')
		await screen.getByLabelText('original link').fill('')
		await screen.getByRole('button', { name: 'save' }).click()

		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({ sourceUrl: null })
		await expect
			.element(screen.getByText('from example.com'))
			.not.toBeInTheDocument()
	})

	test('keeps more than one link, and lets an emptied one go', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.sourceUrl = 'https://example.com/pasta'
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		await screen.getByRole('button', { name: 'add another link' }).click()
		await screen.getByLabelText('link').fill('youtube.com/watch?v=pasta')
		await userEvent.keyboard('{Enter}')
		await expect
			.element(screen.getByRole('button', { name: 'edit link' }))
			.toHaveTextContent('youtube video')
		await expectIsolatedScreenshot(
			screen.getByRole('group', { name: 'about the recipe' }),
			'recipe-links',
		)

		// A link added and left empty is not kept.
		await screen.getByRole('button', { name: 'add another link' }).click()
		await expect.element(screen.getByLabelText('link')).toHaveFocus()
		await userEvent.keyboard('{Escape}')
		await expect.element(screen.getByLabelText('link')).not.toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'edit link' }).elements(),
		).toHaveLength(1)

		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				sourceUrl: 'https://example.com/pasta',
				links: ['https://youtube.com/watch?v=pasta'],
			})
	})

	test('points a recipe to a youtube video, adding the scheme', async () => {
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		await screen.getByRole('button', { name: 'add original link' }).click()
		await screen.getByLabelText('original link').fill('youtube.com/watch?v=abc')
		await expect
			.element(screen.getByText('a video to cook along with.'))
			.toBeVisible()
		await screen.getByRole('button', { name: 'save' }).click()

		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({ sourceUrl: 'https://youtube.com/watch?v=abc' })
		await expect
			.element(screen.getByRole('link', { name: 'watch on youtube' }))
			.toBeVisible()
	})

	test('exports one recipe as a file from its menu', async () => {
		const click = vi
			.spyOn(HTMLAnchorElement.prototype, 'click')
			.mockImplementation(() => undefined)

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await fromMenu(screen, 'save as a file')
		await expect.poll(() => click.mock.calls.length).toBe(1)
		expect(updateCalls.exported).toEqual(['recipe-1'])
	})

	test('shows placeholders when content is empty', async () => {
		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await expect.element(screen.getByText('no ingredients yet')).toBeVisible()
		await expect.element(screen.getByText('no steps yet')).toBeVisible()
	})

	test('keeps ingredient text together in recipe order', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'200g pasta',
			'2 large eggs (, at room temperature)',
			'12oz / 340g fresh spinach',
			'500g beef mince ((ground beef), any fat % you like)',
		]
		// Signed out, so the lines say nothing of what's to buy.
		const { screen } = await renderRoute({ path: '/recipes/recipe-1' })

		await expect.element(screen.getByText('200g pasta')).toBeVisible()
		expect(
			[...document.querySelectorAll('table[aria-label="ingredients"] tr')].map(
				(row) => row.textContent,
			),
		).toEqual([
			'200g pasta',
			'2 large eggs (at room temperature)',
			'12oz / 340g fresh spinach',
			'500g beef mince (ground beef, any fat % you like)',
		])
		await expect
			.element(screen.getByText('dairy & eggs', { exact: true }))
			.not.toBeInTheDocument()
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
			window.innerWidth,
		)
	})

	test('does not treat a source heading as an ingredient', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['## for the sauce', '1 tbsp miso']
		pantryState.items = [kept('salt')]

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await expect.element(screen.getByText('for the sauce')).toBeVisible()
		await expect
			.element(screen.getByText('## for the sauce'))
			.not.toBeInTheDocument()
		await expect
			.element(screen.getByText('1 tbsp miso', { exact: true }))
			.toBeVisible()
		// Only the food has a mark; its section has nothing to say.
		await expect.element(have(screen, '1 tbsp miso')).not.toBeChecked()
		expect(screen.getByRole('checkbox').elements()).toHaveLength(1)
	})

	test('shows publisher and personal notes separately', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.sourceNotes = 'Use a heavy pan.'
		recipeState.recipe.notes = 'Add more lemon.'
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		await expect
			.element(screen.getByRole('heading', { name: 'recipe notes' }))
			.toBeVisible()
		await expect.element(screen.getByText('Use a heavy pan.')).toBeVisible()
		await expect.element(screen.getByText('Add more lemon.')).toBeVisible()
	})

	test('saves edited ingredients and free-form steps', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta']
		recipeState.recipe.steps = ['boil the pasta']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await screen.getByRole('button', { name: 'add ingredient' }).click()
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 2' }))
			.toHaveFocus()
		await userEvent.keyboard('2 tbsp butter')
		// The suggestions would sit over the button.
		await userEvent.keyboard('{Escape}')
		await screen.getByRole('button', { name: 'add step' }).click()
		// Return breaks a line, and twice starts the next step.
		await userEvent.keyboard('stir in{Enter}the butter{Enter}{Enter}serve')
		await expect
			.element(screen.getByRole('textbox', { name: 'Step 3' }))
			.toHaveValue('serve')
		await screen.getByRole('button', { name: 'save' }).click()

		await expect.element(screen.getByText('2 tbsp butter')).toBeVisible()
		// Each line of a step is one of its own.
		await expect
			.element(screen.getByText('stir in', { exact: true }))
			.toBeVisible()
		await expect
			.element(screen.getByText('the butter', { exact: true }))
			.toBeVisible()
		expect(updateCalls.calls.at(-1)).toMatchObject({
			ingredients: ['200 g pasta', '2 tbsp butter'],
			steps: ['boil the pasta', 'stir in\nthe butter', 'serve'],
		})
		expect(updateCalls.calls.at(-1)?.finalize).toBe(false)
	})

	test('moves a line by its dots and removes one by backspacing', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '1 tbsp miso', '1 onion']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		screen
			.getByRole('button', { name: 'Move ingredient 2, 1 tbsp miso' })
			.element()
			.focus()
		await userEvent.keyboard('[Space]')
		await userEvent.keyboard('[ArrowUp]')
		await userEvent.keyboard('[Space]')
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 2' }))
			.toHaveValue('200 g pasta')

		// An emptied line backs out into the one above.
		await screen.getByRole('combobox', { name: 'Ingredient 3' }).fill('')
		await userEvent.keyboard('{Backspace}')
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 2' }))
			.toHaveFocus()
		await screen.getByRole('button', { name: 'save' }).click()

		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)).toMatchObject({
			ingredients: ['1 tbsp miso', '200 g pasta'],
		})
	})

	test('takes the only line of the main card out and back in one move', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '## sauce', '1 tbsp miso']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)

		const handle = screen.getByRole('button', {
			name: 'Move ingredient 1, 200 g pasta',
		})

		await expect.element(handle).toBeVisible()
		handle.element().focus()
		await userEvent.keyboard('[Space]')
		await userEvent.keyboard('[ArrowDown]')
		await expect.element(screen.getByText(/first in sauce/)).toBeInTheDocument()
		await userEvent.keyboard('[ArrowUp]')
		await expect
			.element(screen.getByText(/first in main ingredients/))
			.toBeInTheDocument()
	})

	test('keeps a section with lines from saving until it has a name', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '## sauce', '1 tbsp miso']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		const sectionName = screen.getByRole('textbox', { name: 'Section name 2' })
		await sectionName.fill('')
		await screen.getByRole('button', { name: 'save', exact: true }).click()

		// Nothing saves; the way is pointed to the section that needs a name.
		await expect.element(sectionName).toHaveFocus()
		await expect.element(sectionName).toHaveAttribute('aria-invalid', 'true')
		await expect.element(screen.getByText('needs a name')).toBeVisible()
		await expect
			.element(screen.getByText('name the marked section to save'))
			.toBeVisible()
		expect(updateCalls.calls).toEqual([])
		await expectIsolatedScreenshot(
			screen.getByRole('group', { name: 'ingredients' }),
			'section-needs-name',
		)

		await sectionName.fill('for the sauce')
		await expect
			.element(screen.getByText('needs a name'))
			.not.toBeInTheDocument()
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				ingredients: ['200 g pasta', '## for the sauce', '1 tbsp miso'],
			})
	})

	test('folds the cards to their names to move a whole section', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'## sauce',
			'1 tbsp miso',
			'2 tbsp butter',
			'## pasta',
			'200 g pasta',
			'## to serve',
			'basil',
		]

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		// The page stays put: focus would glide it to the handle, and a card
		// picked up on the way sits a little off its place.
		screen
			.getByRole('button', { name: 'Move group 6, to serve' })
			.element()
			.focus({ preventScroll: true })
		await userEvent.keyboard('[Space]')

		// Carried, the cards fold to their names, and drops land between cards.
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 2' }))
			.not.toBeInTheDocument()
		await expect
			.element(screen.getByRole('button', { name: 'add section' }))
			.not.toBeInTheDocument()
		// Each name says what it holds, once the cards have closed up.
		await expect.element(screen.getByText('2 ingredients')).toBeVisible()
		await Promise.all(
			document.getAnimations().map((animation) => animation.finished),
		)
		await expectIsolatedScreenshot(
			screen.getByRole('group', { name: 'ingredients' }),
			'sections-folded',
		)
		await userEvent.keyboard('[ArrowUp]')
		await userEvent.keyboard('[ArrowUp]')
		await userEvent.keyboard('[Space]')

		// Put down, the cards open again.
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 2' }))
			.toBeVisible()
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				ingredients: [
					'## to serve',
					'basil',
					'## sauce',
					'1 tbsp miso',
					'2 tbsp butter',
					'## pasta',
					'200 g pasta',
				],
			})
	})

	test('moves the main card like any section, naming it as it goes', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '## sauce', '1 tbsp miso']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		await screen
			.getByRole('button', { name: 'options for section main ingredients' })
			.click()
		await screen.getByRole('menuitem', { name: 'move down' }).click()
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				ingredients: [
					'## sauce',
					'1 tbsp miso',
					'## main ingredients',
					'200 g pasta',
				],
			})
	})

	test('leaves the main card unnamed when it is picked up and put back', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '## sauce', '1 tbsp miso']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		screen
			.getByRole('button', { name: /^Move main ingredients/ })
			.element()
			.focus()
		await userEvent.keyboard('[Space]')
		await userEvent.keyboard('{Escape}')
		// The handle keeps the focus, and nothing changed, so there is nothing
		// to save.
		await expect
			.element(screen.getByRole('button', { name: /^Move main ingredients/ }))
			.toHaveFocus()
		await expect
			.element(screen.getByRole('button', { name: 'save', exact: true }))
			.toBeDisabled()
	})

	test('carries a section above the main card, which takes its name', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '## sauce', '1 tbsp miso']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		screen
			.getByRole('button', { name: 'Move group 2, sauce' })
			.element()
			.focus()
		await userEvent.keyboard('[Space]')
		await userEvent.keyboard('[ArrowUp]')
		await userEvent.keyboard('[Space]')
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				ingredients: [
					'## sauce',
					'1 tbsp miso',
					'## main ingredients',
					'200 g pasta',
				],
			})
	})

	test('steps the one section above the unnamed main card', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '## sauce', '1 tbsp miso']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		await screen
			.getByRole('button', { name: 'options for section sauce' })
			.click()
		await screen.getByRole('menuitem', { name: 'move up' }).click()
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				ingredients: [
					'## sauce',
					'1 tbsp miso',
					'## main ingredients',
					'200 g pasta',
				],
			})
	})

	test('steps a section up and down from its menu', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'## sauce',
			'1 tbsp miso',
			'## pasta',
			'200 g pasta',
		]

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)

		const options = screen.getByRole('button', {
			name: 'options for section sauce',
		})

		await options.click()
		// First already, it only goes down.
		await expect
			.element(screen.getByRole('menuitem', { name: 'move up' }))
			.not.toBeInTheDocument()
		await screen.getByRole('menuitem', { name: 'move down' }).click()
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({
				ingredients: ['## pasta', '200 g pasta', '## sauce', '1 tbsp miso'],
			})
	})

	test('leaves the lines unopened when a line is taken by its dots', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '1 tbsp miso']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await screen.getByRole('combobox', { name: 'Ingredient 1' }).click()
		await expect
			.element(screen.getByRole('toolbar', { name: 'amount' }))
			.toBeVisible()

		const handle = screen.getByRole('button', {
			name: 'Move ingredient 2, 1 tbsp miso',
		})

		await handle.click()

		// Neither the line being written nor the one taken opens for editing.
		await expect
			.element(screen.getByRole('toolbar', { name: 'amount' }))
			.not.toBeInTheDocument()
		expect(document.activeElement).not.toBe(handle.element())
	})

	test('starts a group from a line ending in a colon', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'200 g pasta',
			'1 tbsp miso',
			'2 tbsp butter',
		]

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await screen.getByRole('combobox', { name: 'Ingredient 1' }).click()
		await userEvent.keyboard('{End}{Enter}for the sauce:')
		await userEvent.keyboard('{Escape}{Enter}')
		await expect
			.element(screen.getByRole('textbox', { name: 'Section name 2' }))
			.toHaveValue('for the sauce')
		// The blank line it opened backs out into the name.
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 3' }))
			.toHaveFocus()
		await userEvent.keyboard('{Backspace}')
		await expect
			.element(screen.getByRole('textbox', { name: 'Section name 2' }))
			.toHaveFocus()
		screen.getByRole('textbox', { name: 'Section name 2' }).element().blur()
		await expectIsolatedScreenshot(
			screen.getByRole('group', { name: 'ingredients' }),
			'ingredient-sections',
		)
		await screen.getByRole('button', { name: 'save' }).click()

		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)).toMatchObject({
			ingredients: [
				'200 g pasta',
				'## for the sauce',
				'1 tbsp miso',
				'2 tbsp butter',
			],
		})
	})

	test('steps an amount and swaps its unit from the bar under the line', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['1 tbsp miso', '200 g pasta']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		const line = screen.getByRole('combobox', { name: 'Ingredient 1' })
		await line.click()
		const bar = screen.getByRole('toolbar', { name: 'amount' })
		await expect.element(bar).toBeVisible()
		await bar.getByRole('button', { name: 'more' }).click()
		await expect.element(line).toHaveValue('1 ½ tbsp miso')
		// The caret stays in the line, so typing carries on.
		await expect.element(line).toHaveFocus()
		await bar.getByRole('button', { name: 'tsp' }).click()
		await expect.element(line).toHaveValue('1 ½ tsp miso')
		await expectIsolatedScreenshot(
			screen.getByRole('list', { name: 'ingredient lines' }),
			'ingredient-amount-bar',
		)
		await screen.getByRole('button', { name: 'save' }).click()

		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)).toMatchObject({
			ingredients: ['1 ½ tsp miso', '200 g pasta'],
		})
	})

	test('offers a likely amount for a line written without one', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['garlic', 'salt to taste', '200 g pasta']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)

		const guess = screen.getByRole('button', {
			name: 'Use 3 cloves for garlic',
		})

		await expect.element(guess).toBeVisible()
		// A line that goes by feel is left as it is.
		await expect
			.element(screen.getByRole('button', { name: /for salt to taste/ }))
			.not.toBeInTheDocument()
		await expectIsolatedScreenshot(
			screen.getByRole('list', { name: 'ingredient lines' }),
			'ingredient-amount-guess',
		)
		await guess.click()
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 1' }))
			.toHaveValue('3 cloves garlic')
	})

	test('calls an unnamed card main ingredients until it is named', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'2 tsp cumin',
			'1 tbsp chili powder',
			'1 tsp oregano',
		]

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await expect
			.element(screen.getByRole('textbox', { name: 'Section name' }))
			.toHaveAttribute('placeholder', 'main ingredients')
		await expect
			.element(screen.getByRole('button', { name: 'Name it spice blend' }))
			.toBeVisible()
		await expectIsolatedScreenshot(
			screen.getByRole('list', { name: 'ingredient lines' }),
			'ingredient-unnamed-card',
		)
		await screen.getByRole('button', { name: 'Name it spice blend' }).click()
		await expect
			.element(screen.getByRole('textbox', { name: 'Section name 1' }))
			.toHaveValue('spice blend')
		await screen.getByRole('button', { name: 'save' }).click()

		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)?.ingredients?.slice(0, 2)).toEqual([
			'## spice blend',
			'2 tsp cumin',
		])
	})

	test('shows a line as typed while it is edited', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = [
			'## sauce',
			'1 tbsp miso',
			'2 tbsp butter, softened',
			'salt to taste',
		]

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		const field = screen.getByRole('combobox', { name: 'Ingredient 3' })
		field.element().focus()
		await expect.element(field).toHaveFocus()
		await expectIsolatedScreenshot(
			screen.getByRole('group', { name: 'ingredients' }),
			'ingredient-editing',
		)
	})

	test('turns a group back into a line, and joins lines, with backspace', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['## sauce', '1 tbsp miso']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await screen.getByRole('textbox', { name: 'Section name 1' }).click()
		await userEvent.keyboard('{Home}{Backspace}')
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 1' }))
			.toHaveValue('sauce')
		await screen.getByRole('combobox', { name: 'Ingredient 2' }).click()
		await userEvent.keyboard('{Home}{Backspace}')
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 1' }))
			.toHaveValue('sauce 1 tbsp miso')
		await screen.getByRole('button', { name: 'save' }).click()

		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)).toMatchObject({
			ingredients: ['sauce 1 tbsp miso'],
		})
	})

	phoneOnly('folds the ingredients and steps away on a phone', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['200 g pasta', '1 tbsp miso']
		recipeState.recipe.steps = ['boil the pasta']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		const ingredients = screen.getByRole('button', { name: 'ingredients' })
		await ingredients.click()

		// Folded, the list is a card saying what it holds.
		const folded = screen.getByRole('button', {
			name: 'ingredients, 2 ingredients',
		})

		await expect.element(folded).toHaveAttribute('aria-expanded', 'false')
		await expectIsolatedScreenshot(folded, 'ingredients-folded')
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 1' }))
			.not.toBeInTheDocument()
		await folded.click()
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 1' }))
			.toBeVisible()
		await screen.getByRole('button', { name: 'steps' }).click()
		await expect
			.element(screen.getByRole('button', { name: 'steps, 1 step' }))
			.toBeVisible()

		// Folded lists still save what they hold.
		await screen.getByLabelText('notes').fill('more miso')
		await screen.getByRole('button', { name: 'save' }).click()
		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)).toMatchObject({
			ingredients: ['200 g pasta', '1 tbsp miso'],
			steps: ['boil the pasta'],
		})
	})

	describe('regrouping', () => {
		const tikka = {
			ingredients: [
				'1 lb chicken thighs',
				'1 cup plain yogurt',
				'1 tsp salt',
				'2 tbsp butter',
				'1 onion, diced',
				'fresh cilantro',
				'naan',
			],
			steps: [
				'Mix the yogurt and salt, and marinate the chicken in it.',
				'For the sauce, melt the butter and soften the onion.',
				'Serve with naan, scattered with cilantro.',
			],
		}

		beforeEach(() => {
			if (!recipeState.recipe) throw new Error('recipe was not seeded')
			Object.assign(recipeState.recipe, tikka)
		})

		test('organizes the list at once, and saves it as organized', async () => {
			const { screen } = await renderRoute({
				path: '/recipes/recipe-1',
				session,
			})

			await openEditor(screen)
			await screen.getByRole('button', { name: /^organize/ }).click()

			// Taken at once: the sections are the list's own, ready to edit.
			await expect
				.element(screen.getByText('organized into 3 sections'))
				.toBeVisible()
			await expect
				.element(screen.getByRole('textbox', { name: 'Section name 5' }))
				.toHaveValue('for the sauce')

			// The lines have settled into their groups.
			await Promise.all(
				document.getAnimations().map((animation) => animation.finished),
			)
			await expectIsolatedScreenshot(
				screen.getByRole('group', { name: 'ingredients' }),
				'ingredient-regroup',
			)
			await screen.getByRole('button', { name: 'save' }).click()

			await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
			expect(updateCalls.calls.at(-1)).toMatchObject({
				ingredients: [
					'## for the marinade',
					'1 lb chicken thighs',
					'1 cup plain yogurt',
					'1 tsp salt',
					'## for the sauce',
					'2 tbsp butter',
					'1 onion, diced',
					'## to serve',
					'fresh cilantro',
					'naan',
				],
			})
		})

		test('undoes an organized list back to how it was', async () => {
			const { screen } = await renderRoute({
				path: '/recipes/recipe-1',
				session,
			})

			await openEditor(screen)

			const pill = screen
				.getByRole('button', { name: 'not now' })
				.element().parentElement

			if (!pill) throw new Error('missing the organize offer')
			// The offer fades in; capture it settled.
			await Promise.all(
				document.getAnimations().map((animation) => animation.finished),
			)
			await expectIsolatedScreenshot(pill, 'ingredient-organize-offer')

			await screen.getByRole('button', { name: /^organize/ }).click()
			await screen.getByRole('button', { name: 'undo' }).click()
			await expect
				.element(screen.getByRole('combobox', { name: 'Ingredient 1' }))
				.toHaveValue('1 lb chicken thighs')
			// Undone, the offer stands again, to go back and forth between them.
			await expect
				.element(screen.getByText('organized into 3 sections'))
				.not.toBeInTheDocument()
			await screen.getByRole('button', { name: /^organize/ }).click()
			await expect
				.element(screen.getByRole('textbox', { name: 'Section name 5' }))
				.toHaveValue('for the sauce')
		})

		test('waves the offer off', async () => {
			const { screen } = await renderRoute({
				path: '/recipes/recipe-1',
				session,
			})

			await openEditor(screen)
			await screen.getByRole('button', { name: 'not now' }).click()
			await expect
				.element(screen.getByRole('button', { name: /^organize/ }))
				.not.toBeInTheDocument()
		})
	})

	test('keeps an imported photo unless it is changed', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.imageUrl = '/sprites/pantry/apple.png'

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await screen.getByLabelText('notes').fill('crispier')
		await screen.getByRole('button', { name: 'save' }).click()
		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)?.imageUrl).toBeUndefined()

		await openEditor(screen)
		await screen.getByRole('button', { name: 'Remove photo' }).click()
		await expect
			.element(screen.getByLabelText('Recipe photo'))
			.toBeInTheDocument()
		await screen.getByRole('button', { name: 'save' }).click()
		await expect.poll(() => updateCalls.calls.at(-1)?.imageUrl).toBeNull()
	})

	test('uploads a photo for a recipe without one', async () => {
		const realFetch = globalThis.fetch.bind(globalThis)

		vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
			new Request(input).url.startsWith('https://storage.test/')
				? Promise.resolve(new Response(null, { status: 200 }))
				: realFetch(input, init),
		)

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await userEvent.upload(
			screen.getByLabelText('Recipe photo'),
			new File(['x'], 'pasta.png', { type: 'image/png' }),
		)
		await expect
			.element(screen.getByRole('button', { name: 'Remove photo' }))
			.toBeVisible()
		await screen.getByRole('button', { name: 'save' }).click()

		await expect.poll(() => updateCalls.calls.at(-1)).toBeDefined()
		expect(updateCalls.calls.at(-1)?.imageUrl).toBe('recipes/user-1-photo')
	})

	test('captures the recipe editor with its actions pinned', async () => {
		fillRecipe()
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		await expect
			.element(screen.getByRole('button', { name: 'save', exact: true }))
			.toBeVisible()
		await expectPageScreenshot(screen.container, 'recipe-editor')
	})

	test('keeps an invalid source link in the editor until corrected', async () => {
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		await openEditor(screen)
		await screen.getByRole('button', { name: 'add original link' }).click()
		const source = screen.getByRole('textbox', { name: 'original link' })
		await source.fill('not a url')
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect.element(source).toHaveFocus()
		await expect
			.element(screen.getByText(/look like a web address yet/))
			.toBeVisible()
		expect(updateCalls.calls).toHaveLength(0)
		await source.fill('example.com/recipe')
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({ sourceUrl: 'https://example.com/recipe' })
	})

	test('enables save only for changes and summarizes them', async () => {
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		await openEditor(screen)
		const save = screen.getByRole('button', { name: 'save', exact: true })
		await expect.element(save).toBeDisabled()
		const notes = screen.getByLabelText('notes')
		await notes.fill('more lemon')
		await expect.element(save).toBeEnabled()
		await expect.element(screen.getByText('not saved yet: notes')).toBeVisible()
		await notes.fill('')
		await expect.element(save).toBeDisabled()
		await expect
			.element(screen.getByText('not saved yet: notes'))
			.not.toBeInTheDocument()
	})

	test('saves edits only when save is pressed', async () => {
		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })
		await openEditor(screen)
		await screen.getByLabelText('notes').fill('more lemon')
		expect(updateCalls.calls).toHaveLength(0)
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect
			.poll(() => updateCalls.calls.at(-1))
			.toMatchObject({ notes: 'more lemon' })
	})

	test('opens a draft in the editor and finalizes it', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.finalizedAt = null
		recipeState.recipe.ingredients = ['⅓ cup flour', '⅛ tsp salt']
		recipeState.recipe.steps = ['boil the pasta']

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await screen.getByRole('button', { name: 'save' }).click()

		await expect.element(screen.getByText('⅓ cup flour')).toBeVisible()
		await expect
			.element(screen.getByRole('button', { name: 'recipe options' }))
			.toBeVisible()
		expect(updateCalls.calls.at(-1)?.finalize).toBe(true)
	})

	test('keeps the steps ticked after a look elsewhere', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['1 carrot']
		recipeState.recipe.steps = ['Chop carrot', 'Roast it']
		onTheStove()

		const { screen, router } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await tap(screen.getByRole('checkbox', { name: 'step 1: Chop carrot' }))
		await expect
			.poll(() => planState.stove.get('recipe-1'))
			.toEqual({ active: true, checked: ['s0'] })

		await router.navigate({ to: '/recipes' })
		await router.navigate({
			to: '/recipes/$recipeId',
			params: { recipeId: 'recipe-1' },
		})
		await expect
			.element(screen.getByRole('checkbox', { name: 'step 1: Chop carrot' }))
			.toBeChecked()
		await expect
			.element(screen.getByRole('checkbox', { name: 'step 2: Roast it' }))
			.not.toBeChecked()
	})

	test('edits the name and notes', async () => {
		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await screen.getByLabelText('name').fill('brown butter pasta')
		await screen.getByLabelText('notes').fill('more lemon')
		await screen.getByRole('button', { name: 'save' }).click()

		await expect
			.element(screen.getByRole('heading', { name: 'brown butter pasta' }))
			.toBeVisible()
		await expect.element(screen.getByText('more lemon')).toBeVisible()
		expect(updateCalls.calls.at(-1)).toMatchObject({
			title: 'brown butter pasta',
			notes: 'more lemon',
		})
	})

	test('links to the site a recipe was imported from', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.sourceUrl = 'https://www.example.com/miso-pasta'

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await expect
			.element(screen.getByRole('link', { name: 'example.com' }))
			.toHaveAttribute('href', 'https://www.example.com/miso-pasta')
	})

	test('shows the logo of a known source site', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.sourceUrl = 'https://www.bbcgoodfood.com/recipes/dal'

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		const link = screen.getByRole('link', { name: 'bbcgoodfood.com' })

		await expect
			.element(link)
			.toHaveAttribute('href', recipeState.recipe.sourceUrl)
		expect(link.element().querySelector('img')?.getAttribute('src')).toBe(
			'/import-sites/bbcgoodfood.png',
		)
	})

	test('deletes only after confirming', async () => {
		const { router, screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await openEditor(screen)
		await screen.getByRole('button', { name: 'more' }).click()
		await page.getByRole('menuitem', { name: 'delete recipe' }).click()
		await expect

			.element(page.getByText('there is no undo', { exact: false }))
			.toBeVisible()
		await page.getByRole('button', { name: 'keep it' }).click()
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
		expect(updateCalls.deleted).toEqual([])

		await screen.getByRole('button', { name: 'more' }).click()
		await page.getByRole('menuitem', { name: 'delete recipe' }).click()
		await page.getByRole('button', { name: 'delete', exact: true }).click()

		await expect.poll(() => router.state.location.pathname).toBe('/recipes')
		expect(updateCalls.deleted).toEqual(['recipe-1'])
		// Nothing of it was on the list, so nothing was offered.
		expect(updateCalls.withGroceries).toEqual([false])
	})

	test("offers to take a deleted recipe's foods off the list", async () => {
		groceryWaiting.items = [
			{
				id: 'pasta',
				text: '200 g pasta',
				checkedAt: null,
				recipes: [{ id: 'recipe-1', title: 'miso butter pasta' }],
			},
		]

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		await screen.getByRole('button', { name: 'more' }).click()
		await page.getByRole('menuitem', { name: 'delete recipe' }).click()

		const offer = page.getByRole('checkbox', {
			name: 'also take its food off your list',
		})

		await expect.element(offer).toBeChecked()
		await page.getByRole('button', { name: 'delete', exact: true }).click()
		await expect.poll(() => updateCalls.withGroceries).toEqual([true])
	})

	test('adds a shared recipe to the shelf and takes it back off', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		Object.assign(recipeState.recipe, {
			userId: null,
			saved: false,
			owned: false,
			savedAt: null,
		})

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		await screen.getByRole('button', { name: /^save / }).click()
		await expect.poll(() => recipeState.recipe?.saved).toBe(true)
		expect(updateCalls.saved).toEqual(['recipe-1'])
		// The saved state wears the eggplant accent.
		await expect
			.element(screen.getByRole('button', { name: /^unsave / }))
			.toBeVisible()

		const bookmark = screen
			.getByRole('button', { name: /^unsave / })
			.element()
			.querySelector('svg')

		if (!bookmark) throw new Error('saved button is missing its bookmark')
		// The icon takes the button's colour, which fades in.
		await expect
			.poll(() => getComputedStyle(bookmark).color)
			.toBe('rgb(47, 85, 173)')
		// On a phone, the toast lands over it.
		toast.dismiss()
		// A saved recipe's bookmark asks before taking it back off the shelf.
		await screen.getByRole('button', { name: /^unsave / }).click()
		await page.getByRole('button', { name: 'keep it' }).click()
		expect(updateCalls.deleted).toEqual([])
		await screen.getByRole('button', { name: /^unsave / }).click()
		await expect

			.element(page.getByText('it comes off your shelf', { exact: false }))
			.toBeVisible()
		await page.getByRole('button', { name: 'remove', exact: true }).click()
		await expect.poll(() => recipeState.recipe?.saved).toBe(false)
		expect(updateCalls.deleted).toEqual(['recipe-1'])
		await expect
			.element(screen.getByRole('button', { name: /^save / }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('heading', { name: 'miso butter pasta' }))
			.toBeVisible()
	})

	test('opens a published recipe to edit instead of sending it to its page', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		// Its readable page only reads, so editing stays at this address.
		Object.assign(recipeState.recipe, {
			userId: null,
			owned: false,
			publicPath: '/sites/example/miso',
		})

		const { screen, router } = await renderRoute({ path: '/recipes', session })

		await router.navigate({
			to: '/recipes/$recipeId',
			params: { recipeId: 'recipe-1' },
			state: { editing: true },
		})
		await expect
			.element(screen.getByRole('combobox', { name: 'Ingredient 1' }))
			.toBeVisible()
		expect(router.state.location.pathname).toBe('/recipes/recipe-1')
	})

	test('keeps the way back to a search when a found recipe is published', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		Object.assign(recipeState.recipe, {
			userId: null,
			owned: false,
			publicPath: '/sites/example/miso',
		})

		const { router } = await renderRoute({ path: '/recipes', session })

		await router.navigate({
			to: '/recipes/$recipeId',
			params: { recipeId: 'recipe-1' },
			state: { foundBy: 'miso' },
		})
		await expect
			.poll(() => router.state.location.pathname)
			.toBe('/sites/example/miso')
		expect(router.state.location.state.foundBy).toBe('miso')
	})

	test('sends a published recipe back to its page when its edit is cancelled', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		Object.assign(recipeState.recipe, {
			userId: null,
			owned: false,
			publicPath: '/sites/example/miso',
		})

		const { screen, router } = await renderRoute({ path: '/recipes', session })

		await router.navigate({
			to: '/recipes/$recipeId',
			params: { recipeId: 'recipe-1' },
			state: { editing: true },
		})
		await screen.getByRole('button', { name: 'cancel' }).click()
		// The edit request is spent, so a reload would not open the editor again.
		await expect
			.poll(() => router.state.location.pathname)
			.toBe('/sites/example/miso')
		expect(router.state.location.state.editing).toBeUndefined()
	})

	test('keeps the caret in place when the amount is edited from inside', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		recipeState.recipe.ingredients = ['2 tablespoons butter']

		const { screen } = await renderRoute({ path: '/recipes/recipe-1', session })

		await openEditor(screen)
		const line = screen.getByRole('combobox', { name: 'Ingredient 1' })
		await line.click()
		const field = line.element()

		if (!(field instanceof HTMLTextAreaElement)) throw new Error('not a field')
		field.setSelectionRange(1, 1)
		await userEvent.keyboard('0')

		await expect.element(line).toHaveValue('20 tbsp butter')
		expect(field.selectionStart).toBe(2)
	})

	test('copies a shared recipe only once a change is saved', async () => {
		if (!recipeState.recipe) throw new Error('recipe was not seeded')
		Object.assign(recipeState.recipe, {
			userId: null,
			owned: false,
			saved: true,
		})

		const { screen } = await renderRoute({
			path: '/recipes/recipe-1',
			session,
		})

		// Opening the editor copies nothing; cancelling leaves the shelf alone.
		await openEditor(screen)
		await expect
			.element(screen.getByText('in place of the saved one', { exact: false }))
			.toBeVisible()
		await screen.getByRole('button', { name: 'cancel' }).click()
		expect(updateCalls.calls).toEqual([])

		await openEditor(screen)
		await screen
			.getByRole('combobox', { name: 'Ingredient 1' })
			.fill('300 g pasta')
		await screen.getByRole('button', { name: 'save', exact: true }).click()
		await expect.poll(() => updateCalls.calls.at(-1)?.id).toBe('recipe-1')
	})

	describe('asked for before signing in', () => {
		beforeEach(() => {
			if (!recipeState.recipe) throw new Error('recipe was not seeded')
			Object.assign(recipeState.recipe, {
				userId: null,
				saved: false,
				owned: false,
				savedAt: null,
			})
		})

		async function signUpInDialog() {
			getAuthMocks().signUpEmail.mockImplementationOnce(async () => {
				setMockSession(session)

				return { error: null }
			})
			const dialog = page.getByRole('dialog', { name: 'create an account' })
			await dialog.getByLabelText('name').fill('Test User')
			await dialog.getByLabelText('email').fill('test@example.com')
			await dialog.getByLabelText('password').fill('password123')
			await dialog
				.getByRole('button', { name: 'create account', exact: true })
				.click()
		}

		test('saves once the dialog signs the visitor in', async () => {
			const { screen } = await renderRoute({ path: '/recipes/recipe-1' })

			await screen.getByRole('button', { name: /^save / }).click()
			expect(updateCalls.saved).toEqual([])
			await signUpInDialog()

			await expect.poll(() => updateCalls.saved).toEqual(['recipe-1'])
			await expect
				.element(screen.getByRole('button', { name: /^unsave / }))
				.toBeVisible()
		})

		test('saves when the page loads again after google sign-in', async () => {
			const first = await renderRoute({ path: '/recipes/recipe-1' })

			await first.screen.getByRole('button', { name: /^save / }).click()
			await expect
				.element(page.getByRole('dialog', { name: 'create an account' }))
				.toBeVisible()
			// Google sign-in leaves the page and loads it again signed in.
			await first.screen.unmount()

			const next = await renderRoute({ path: '/recipes/recipe-1', session })

			await expect.poll(() => updateCalls.saved).toEqual(['recipe-1'])
			await expect
				.element(next.screen.getByRole('button', { name: /^unsave / }))
				.toBeVisible()
			expect(sessionStorage.getItem('after-sign-in')).toBeNull()
		})

		test('leaves a recipe alone when the account already has it', async () => {
			const first = await renderRoute({ path: '/recipes/recipe-1' })

			await first.screen.getByRole('button', { name: /^save / }).click()
			await first.screen.unmount()
			Object.assign(recipeState.recipe ?? {}, { saved: true })

			const next = await renderRoute({ path: '/recipes/recipe-1', session })

			await expect
				.element(next.screen.getByRole('button', { name: /^unsave / }))
				.toBeVisible()
			expect(updateCalls.saved).toEqual([])
			expect(sessionStorage.getItem('after-sign-in')).toBeNull()
		})

		test('opens the editor once the dialog signs the visitor in', async () => {
			const { screen } = await renderRoute({ path: '/recipes/recipe-1' })

			await openEditor(screen)
			await signUpInDialog()

			await expect
				.element(screen.getByRole('button', { name: 'cancel' }))
				.toBeVisible()
			// Only editing was asked for: nothing is saved or copied yet.
			expect(updateCalls.saved).toEqual([])
			expect(updateCalls.calls).toEqual([])
		})
	})
})

describe('slow recipe', () => {
	afterEach(() => {
		recipeState.hang = false
	})

	test('draws a slow recipe as the reader', async () => {
		const { screen, router } = await renderRoute({
			path: '/recipes/new',
			session,
		})

		recipeState.hang = true
		void router.navigate({
			to: '/recipes/$recipeId',
			params: { recipeId: 'recipe-1' },
		})

		await expectPendingScreenshot(screen, 'recipe-pending')
	})
})
