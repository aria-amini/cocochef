import {
	describe,
	expect,
	test,
	type Database,
} from '@tests/support/fixtures/db'
import { eq, sql } from 'drizzle-orm'

import {
	cookedMeals,
	cookPlans,
	groceryItems,
	pantryItems,
	user,
} from '@/db/schema'
import {
	addGroceriesForUser,
	listGroceriesForUser,
	setGroceryCheckedForUser,
} from '@/lib/groceries/repository'
import {
	createPantryItemsForUser,
	listPantryForUser,
} from '@/lib/pantry/repository'
import {
	createRecipeForUser,
	deleteRecipeForUser,
} from '@/lib/recipes/repository'

import {
	dropPlanForUser,
	finishCookForUser,
	getPlanForUser,
	listCookedForUser,
	listInProgressForUser,
	planCookForUser,
	planIdsForUser,
	startCookForUser,
	unfinishCookForUser,
} from './plans'

async function seedUser(db: Database) {
	const id = crypto.randomUUID()
	await db.insert(user).values({
		id,
		name: 'Cook',
		email: `${id}@example.com`,
		createdAt: new Date(),
		updatedAt: new Date(),
	})

	return id
}

async function seedRecipe(db: Database, userId: string, title: string) {
	const recipe = await createRecipeForUser(
		userId,
		{
			title,
			ingredients: ['## chili', '½ cup cilantro', '1 tsp salt'],
			steps: ['Cook'],
			finalized: true,
		},
		db,
	)

	if (!recipe) throw new Error('recipe was not made')

	return recipe.id
}

describe('recipes in progress', () => {
	test('a tick landing while a cook is finished does not bring it back', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const recipeId = await seedRecipe(db, userId, 'chili')

		const [line] = await addGroceriesForUser(
			userId,
			[{ text: 'cilantro', recipeIds: [recipeId] }],
			db,
		)

		// The tick holds the line, its plan written but not yet landed, until the
		// finish is waiting for that line.
		const finishing = await db.transaction(async (tick) => {
			await tick
				.update(groceryItems)
				.set({ checkedAt: new Date() })
				.where(eq(groceryItems.id, line!.id))
			await tick.insert(cookPlans).values({ userId, recipeId, skipped: [] })

			const finished = finishCookForUser(userId, { recipeId, usedUp: [] }, db)

			await expect
				.poll(async () => {
					const waiting = await db.execute(
						sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
					)

					return waiting.rowCount
				})
				.toBe(1)

			return { finished }
		})

		const done = await finishing.finished
		expect(await planIdsForUser(userId, db)).toEqual([])

		// Undone, it's back in progress, as the tick had it.
		await unfinishCookForUser(userId, { recipeId, ...done }, db)
		expect(await planIdsForUser(userId, db)).toEqual([recipeId])
	})

	test('a recipe goes in progress with its skips, and saving again replaces them', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')

		expect(await getPlanForUser(userId, chili, db)).toBeNull()

		await planCookForUser(
			userId,
			{ recipeId: chili, skipped: ['½ cup cilantro'] },
			db,
		)

		expect(await getPlanForUser(userId, chili, db)).toMatchObject({
			skipped: ['½ cup cilantro'],
		})

		await planCookForUser(userId, { recipeId: chili, skipped: [] }, db)

		expect(await getPlanForUser(userId, chili, db)).toMatchObject({
			skipped: [],
		})
		expect(await planIdsForUser(userId, db)).toEqual([chili])
	})

	test('lists what is in progress newest first, with each recipe to read', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')
		const soup = await seedRecipe(db, userId, 'soup')

		await planCookForUser(
			userId,
			{ recipeId: chili, skipped: [], plannedAt: new Date('2026-11-01') },
			db,
		)
		await planCookForUser(
			userId,
			{ recipeId: soup, skipped: [], plannedAt: new Date('2026-11-10') },
			db,
		)

		const listed = await listInProgressForUser(userId, db)

		expect(listed.map((plan) => plan.title)).toEqual(['soup', 'chili'])
		expect(listed[0]?.steps).toEqual(['Cook'])
		expect(listed[0]?.ingredients).toEqual([
			'## chili',
			'½ cup cilantro',
			'1 tsp salt',
		])
	})

	test('a recipe dropped or deleted is no longer in progress', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')
		const soup = await seedRecipe(db, userId, 'soup')

		await planCookForUser(userId, { recipeId: chili, skipped: [] }, db)
		await planCookForUser(userId, { recipeId: soup, skipped: [] }, db)

		expect(await dropPlanForUser(userId, chili, db)).not.toBeNull()
		await deleteRecipeForUser(userId, soup, db)

		expect(await listInProgressForUser(userId, db)).toEqual([])
	})

	test('a plan is only for a recipe the cook can read', async ({ db }) => {
		const userId = await seedUser(db)
		const other = await seedUser(db)

		const theirs = await createRecipeForUser(
			other,
			{ title: 'secret', ingredients: [], steps: [], finalized: true },
			db,
		)

		await expect(
			planCookForUser(userId, { recipeId: theirs?.id ?? '', skipped: [] }, db),
		).rejects.toThrow('Recipe not found')
	})

	test('cooked, it comes off and the food it used up goes out; undo puts both back', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')

		const [cilantro] = await createPantryItemsForUser(
			userId,
			[{ name: 'cilantro', category: 'vegetables', quantity: 2 }],
			db,
		)

		if (!cilantro) throw new Error('pantry item was not made')

		await planCookForUser(
			userId,
			{
				recipeId: chili,
				skipped: ['1 tsp salt'],
				plannedAt: new Date('2026-11-01'),
			},
			db,
		)

		const done = await finishCookForUser(
			userId,
			{ recipeId: chili, usedUp: [cilantro.id] },
			db,
		)

		expect(await getPlanForUser(userId, chili, db)).toBeNull()

		const [after] = await db
			.select()
			.from(pantryItems)
			.where(eq(pantryItems.id, cilantro.id))

		expect(after).toMatchObject({ level: 'out', quantity: 0 })

		await unfinishCookForUser(userId, { recipeId: chili, ...done }, db)

		expect(await getPlanForUser(userId, chili, db)).toEqual({
			skipped: ['1 tsp salt'],
			plannedAt: new Date('2026-11-01'),
		})

		const [back] = await db
			.select()
			.from(pantryItems)
			.where(eq(pantryItems.id, cilantro.id))

		expect(back).toMatchObject({
			level: cilantro.level,
			quantity: 2,
			confirmedAt: cilantro.confirmedAt,
			boughtAt: cilantro.boughtAt,
		})
	})

	test('undo leaves a newer plan and food restocked since alone', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')

		const [cilantro] = await createPantryItemsForUser(
			userId,
			[{ name: 'cilantro', category: 'vegetables' }],
			db,
		)

		if (!cilantro) throw new Error('pantry item was not made')

		await planCookForUser(
			userId,
			{ recipeId: chili, skipped: ['1 tsp salt'] },
			db,
		)

		const done = await finishCookForUser(
			userId,
			{ recipeId: chili, usedUp: [cilantro.id] },
			db,
		)

		// Before undo: planned again, and the cilantro bought again.
		await planCookForUser(userId, { recipeId: chili, skipped: [] }, db)
		await db
			.update(pantryItems)
			.set({ level: 'plenty', quantity: 3, confirmedAt: new Date() })
			.where(eq(pantryItems.id, cilantro.id))

		await unfinishCookForUser(userId, { recipeId: chili, ...done }, db)

		expect((await getPlanForUser(userId, chili, db))?.skipped).toEqual([])

		const [after] = await db
			.select()
			.from(pantryItems)
			.where(eq(pantryItems.id, cilantro.id))

		expect(after).toMatchObject({ level: 'plenty', quantity: 3 })
	})

	test("undo of an earlier cook leaves a later cook's work alone", async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')
		const soup = await seedRecipe(db, userId, 'soup')

		const [cilantro] = await createPantryItemsForUser(
			userId,
			[{ name: 'cilantro', category: 'vegetables', quantity: 2 }],
			db,
		)

		if (!cilantro) throw new Error('pantry item was not made')

		const chiliDone = await finishCookForUser(
			userId,
			{ recipeId: chili, usedUp: [cilantro.id] },
			db,
		)

		// Bought again, then used up by the soup.
		await db
			.update(pantryItems)
			.set({ level: 'plenty', quantity: 5, confirmedAt: new Date() })
			.where(eq(pantryItems.id, cilantro.id))
		await finishCookForUser(
			userId,
			{ recipeId: soup, usedUp: [cilantro.id] },
			db,
		)

		await unfinishCookForUser(userId, { recipeId: chili, ...chiliDone }, db)

		const [after] = await db
			.select()
			.from(pantryItems)
			.where(eq(pantryItems.id, cilantro.id))

		expect(after).toMatchObject({ level: 'out', quantity: 0 })
	})

	test("cooking never touches another cook's pantry", async ({ db }) => {
		const userId = await seedUser(db)
		const other = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')

		const [theirs] = await createPantryItemsForUser(
			other,
			[{ name: 'cilantro', category: 'vegetables' }],
			db,
		)

		if (!theirs) throw new Error('pantry item was not made')

		const done = await finishCookForUser(
			userId,
			{ recipeId: chili, usedUp: [theirs.id] },
			db,
		)

		expect(done.items).toEqual([])

		const [after] = await db
			.select()
			.from(pantryItems)
			.where(eq(pantryItems.id, theirs.id))

		expect(after?.level).toBe('plenty')
	})

	test('every meal cooked is logged, newest first, and undo takes only its own back', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const other = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')
		const soup = await seedRecipe(db, userId, 'soup')

		const cook = (recipeId: string) =>
			finishCookForUser(userId, { recipeId, usedUp: [] }, db)

		const log = async (id = userId) =>
			(await listCookedForUser(id, db)).map((meal) => meal.title)

		await cook(chili)
		await new Promise((resolve) => setTimeout(resolve, 5))
		await cook(soup)
		await new Promise((resolve) => setTimeout(resolve, 5))
		const again = await cook(chili)

		expect(await log()).toEqual(['chili', 'soup', 'chili'])
		expect(await log(other)).toEqual([])

		await unfinishCookForUser(userId, { recipeId: chili, ...again }, db)

		expect(await log()).toEqual(['soup', 'chili'])
	})
})

describe('a recipe and its groceries', () => {
	const texts = async (db: Database, userId: string) =>
		(await listGroceriesForUser(userId, db)).map((item) => item.text).sort()

	// Chili with two foods to buy, one of them in the cart, and milk of its own.
	async function seedShop(db: Database) {
		const userId = await seedUser(db)
		const recipeId = await seedRecipe(db, userId, 'Chili')

		const ids = {
			c: crypto.randomUUID(),
			s: crypto.randomUUID(),
			m: crypto.randomUUID(),
		}

		await planCookForUser(userId, { recipeId, skipped: [] }, db)
		await addGroceriesForUser(
			userId,
			[
				{
					id: ids.c,
					text: '1 bunch cilantro',
					recipeIds: [recipeId],
				},
				{ id: ids.s, text: '1 box salt', recipeIds: [recipeId] },
				{ id: ids.m, text: 'milk' },
			],
			db,
		)
		await setGroceryCheckedForUser(userId, ids.c, true, db)

		return { userId, recipeId, ids }
	}

	test('starting to cook leaves the list and the pantry alone, and says it is cooking', async ({
		db,
	}) => {
		const { userId, recipeId } = await seedShop(db)

		await startCookForUser(userId, recipeId, db)
		expect(await texts(db, userId)).toEqual([
			'1 box salt',
			'1 bunch cilantro',
			'milk',
		])
		expect(await listPantryForUser(userId, db)).toEqual([])
		expect((await listInProgressForUser(userId, db))[0]?.cooking).toBe(true)
	})

	test('cooked, what was left to buy for it goes, and undo brings it back', async ({
		db,
	}) => {
		const { userId, recipeId, ids } = await seedShop(db)
		await startCookForUser(userId, recipeId, db)

		// The cilantro, used up straight from the cart, goes too.
		const done = await finishCookForUser(
			userId,
			{ recipeId, usedUp: [], fromCart: [ids.c] },
			db,
		)

		expect(await texts(db, userId)).toEqual(['milk'])

		await unfinishCookForUser(userId, { recipeId, ...done }, db)

		expect(await texts(db, userId)).toEqual([
			'1 box salt',
			'1 bunch cilantro',
			'milk',
		])
		expect(
			(await listGroceriesForUser(userId, db)).find((line) => line.id === ids.c)
				?.checkedAt,
		).not.toBeNull()
		expect(await getPlanForUser(userId, recipeId, db)).not.toBeNull()
	})

	test("undo leaves a line the cook typed as theirs, not the recipe's", async ({
		db,
	}) => {
		const { userId, recipeId, ids } = await seedShop(db)
		await addGroceriesForUser(
			userId,
			[{ text: 'milk', recipeIds: [recipeId] }],
			db,
		)
		await setGroceryCheckedForUser(userId, ids.m, true, db)

		const done = await finishCookForUser(
			userId,
			{ recipeId, usedUp: [], fromCart: [ids.m] },
			db,
		)

		expect(await texts(db, userId)).not.toContain('milk')
		await unfinishCookForUser(userId, { recipeId, ...done }, db)
		await setGroceryCheckedForUser(userId, ids.m, false, db)
		await dropPlanForUser(userId, recipeId, db, true)
		expect(await texts(db, userId)).toContain('milk')
	})

	test('not in progress, taking it off leaves its groceries on the list', async ({
		db,
	}) => {
		const { userId, recipeId } = await seedShop(db)
		await dropPlanForUser(userId, recipeId, db)

		expect(await dropPlanForUser(userId, recipeId, db, true)).toBeNull()
		expect(await texts(db, userId)).toEqual([
			'1 box salt',
			'1 bunch cilantro',
			'milk',
		])
	})

	test('undo takes back its own meal, not another finished at the same moment', async ({
		db,
	}) => {
		const { userId, recipeId } = await seedShop(db)
		const first = await finishCookForUser(userId, { recipeId, usedUp: [] }, db)
		const second = await finishCookForUser(userId, { recipeId, usedUp: [] }, db)

		await db.update(cookedMeals).set({ cookedAt: first.finishedAt })
		await unfinishCookForUser(
			userId,
			{ recipeId, ...second, finishedAt: first.finishedAt },
			db,
		)

		expect(await listCookedForUser(userId, db)).toMatchObject([
			{ id: first.mealId },
		])
	})

	test('removed, food already in the cart stays and no longer brings it back', async ({
		db,
	}) => {
		const { userId, recipeId, ids } = await seedShop(db)
		const gone = await dropPlanForUser(userId, recipeId, db, true)

		expect(await texts(db, userId)).toEqual(['1 bunch cilantro', 'milk'])

		await setGroceryCheckedForUser(userId, ids.c, false, db)
		await setGroceryCheckedForUser(userId, ids.c, true, db)
		expect(await getPlanForUser(userId, recipeId, db)).toBeNull()

		await planCookForUser(
			userId,
			{ recipeId, skipped: [], groceries: gone?.groceries },
			db,
		)
		expect(await texts(db, userId)).toEqual([
			'1 box salt',
			'1 bunch cilantro',
			'milk',
		])
	})
})
