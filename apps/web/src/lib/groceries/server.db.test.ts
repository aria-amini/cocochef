import {
	describe,
	expect,
	test,
	type Database,
} from '@tests/support/fixtures/db'
import { eq } from 'drizzle-orm'

import { pantryItems, recipes, user } from '@/db/schema'
import { finishCookForUser, getPlanForUser } from '@/lib/cooking/plans'
import {
	createPantryItemsForUser,
	listPantryForUser,
	setPantryItemLevelForUser,
} from '@/lib/pantry/repository'
import { createRecipeForUser } from '@/lib/recipes/repository'

import {
	addGroceriesForUser,
	clearCheckedGroceriesForUser,
	clearGroceriesForUser,
	countWaitingGroceriesForUser,
	deleteGroceryForUser,
	joinGroceryForUser,
	leaveGroceryForUser,
	leaveRecipeForUser,
	listGroceriesForUser,
	recipeLinesForUser,
	renameGroceryForUser,
	restoreCartForUser,
	setGroceryCheckedForUser,
} from './repository'

async function seedRecipe(db: Database, userId: string, title: string) {
	const recipe = await createRecipeForUser(
		userId,
		{ title, ingredients: ['1 onion'], steps: ['Cook'], finalized: true },
		db,
	)

	if (!recipe) throw new Error('recipe was not made')

	return recipe.id
}

async function seedUser(db: Database) {
	const id = crypto.randomUUID()
	await db.insert(user).values({
		id,
		name: 'Test User',
		email: `${id}@example.com`,
		createdAt: new Date(),
		updatedAt: new Date(),
	})

	return id
}

describe('groceries', () => {
	test('ticking food bought for a recipe puts it in progress, and cooked, nothing brings it back', async ({
		db,
	}) => {
		const userId = await seedUser(db)

		const pasta = await createRecipeForUser(
			userId,
			{
				title: 'pasta',
				ingredients: ['1 onion', '1 tsp salt'],
				steps: ['Cook'],
				finalized: true,
			},
			db,
		)

		const [onion, milk] = await addGroceriesForUser(
			userId,
			[{ text: '2 onions', recipeIds: [pasta!.id] }, { text: 'milk' }],
			db,
		)

		await setGroceryCheckedForUser(userId, milk!.id, true, db)
		expect(await getPlanForUser(userId, pasta!.id, db)).toBeNull()

		await setGroceryCheckedForUser(userId, onion!.id, true, db)
		await clearCheckedGroceriesForUser(userId, db)

		expect(await getPlanForUser(userId, pasta!.id, db)).toMatchObject({
			skipped: ['1 tsp salt'],
		})

		const [more] = await addGroceriesForUser(
			userId,
			[{ text: '2 onions', recipeIds: [pasta!.id] }],
			db,
		)

		await setGroceryCheckedForUser(userId, more!.id, true, db)
		await finishCookForUser(userId, { recipeId: pasta!.id, usedUp: [] }, db)
		await setGroceryCheckedForUser(userId, more!.id, false, db)
		await setGroceryCheckedForUser(userId, more!.id, true, db)

		expect(await getPlanForUser(userId, pasta!.id, db)).toBeNull()
	})

	test('one food bought on its own does not start a recipe missing others', async ({
		db,
	}) => {
		const userId = await seedUser(db)

		const pasta = await createRecipeForUser(
			userId,
			{
				title: 'pasta',
				ingredients: ['1 onion', '1 lb shrimp'],
				steps: ['Cook'],
				finalized: true,
			},
			db,
		)

		const [onion] = await addGroceriesForUser(
			userId,
			[{ text: '2 onions', recipeIds: [pasta!.id] }],
			db,
		)

		await setGroceryCheckedForUser(userId, onion!.id, true, db)

		expect(await getPlanForUser(userId, pasta!.id, db)).toBeNull()
	})

	test('shelves items by aisle and skips what is already waiting', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const pasta = await seedRecipe(db, userId, 'pasta')

		await addGroceriesForUser(
			userId,
			[{ text: '1 onion' }, { text: '2 tbsp butter', recipeIds: [pasta] }],
			db,
		)

		const again = await addGroceriesForUser(
			userId,
			[{ text: '1 Onion' }, { text: 'milk' }, { text: 'milk' }],
			db,
		)

		expect(again.map((item) => item.text)).toEqual(['milk'])

		const items = await listGroceriesForUser(userId, db)
		expect(items.map((item) => [item.text, item.category])).toEqual([
			['1 onion', 'vegetables'],
			['2 tbsp butter', 'dairy'],
			['milk', 'dairy'],
		])
		expect(items[1]?.recipes).toEqual([
			{ id: pasta, title: 'pasta', made: true },
		])
		expect(items[0]?.recipes).toEqual([])
	})

	test('keeps every recipe that asks for a food on its one line', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const pasta = await seedRecipe(db, userId, 'pasta')
		const soup = await seedRecipe(db, userId, 'soup')

		await addGroceriesForUser(
			userId,
			[{ text: '1 onion', recipeIds: [pasta] }],
			db,
		)

		// The same food again, for another recipe: still one line, now for both.
		const again = await addGroceriesForUser(
			userId,
			[{ text: '1 Onion', recipeIds: [soup] }],
			db,
		)

		expect(again).toEqual([])

		const [onion, ...rest] = await listGroceriesForUser(userId, db)
		expect(rest).toEqual([])
		expect(onion?.recipes.map((recipe) => recipe.title).sort()).toEqual([
			'pasta',
			'soup',
		])

		// A recipe that goes takes its mark with it.
		await db.delete(recipes).where(eq(recipes.id, soup))
		expect(
			(await listGroceriesForUser(userId, db))[0]?.recipes.map(
				(recipe) => recipe.title,
			),
		).toEqual(['pasta'])
	})

	test('marks a line only with recipes that are there and the cook can see', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const other = await seedUser(db)
		const pasta = await seedRecipe(db, userId, 'pasta')
		const soup = await seedRecipe(db, userId, 'soup')
		const gone = await seedRecipe(db, userId, 'gone')

		// Written by someone else and never shared.
		const theirs = await createRecipeForUser(
			other,
			{ title: 'secret', ingredients: ['1 onion'], steps: ['Cook'] },
			db,
		)

		await db.delete(recipes).where(eq(recipes.id, gone))
		await addGroceriesForUser(
			userId,
			[
				{ text: '1 onion', recipeIds: [pasta, gone, theirs!.id] },
				// The same line again, for one it's only shared with: undoing a
				// removal sends both.
				{ text: '1 onion', recipeIds: [soup] },
			],
			db,
		)

		const [onion] = await listGroceriesForUser(userId, db)

		expect(onion?.recipes).toHaveLength(2)
		expect(onion?.recipes).toEqual(
			expect.arrayContaining([
				{ id: pasta, title: 'pasta', made: true },
				{ id: soup, title: 'soup', made: false },
			]),
		)
	})

	test('takes one recipe off a shared line, leaving the rest', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const pasta = await seedRecipe(db, userId, 'pasta')
		const soup = await seedRecipe(db, userId, 'soup')

		await addGroceriesForUser(
			userId,
			[{ text: '2 onions', recipeIds: [pasta, soup] }],
			db,
		)

		const [line] = await listGroceriesForUser(userId, db)

		await leaveGroceryForUser(userId, line!.id, soup, '1 onion', db)

		const [left] = await listGroceriesForUser(userId, db)
		expect(left?.text).toBe('1 onion')
		expect(left?.recipes).toEqual([{ id: pasta, title: 'pasta', made: true }])
	})

	test('another recipe joins a line with enough for both, or not at all', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const otherId = await seedUser(db)
		const pasta = await seedRecipe(db, userId, 'pasta')
		const soup = await seedRecipe(db, userId, 'soup')

		const [line] = await addGroceriesForUser(
			userId,
			[{ text: '1 onion', recipeIds: [pasta] }],
			db,
		)

		const join = (cook: string) =>
			joinGroceryForUser(cook, line!.id, [soup], '3 onions', db)

		await expect(join(otherId)).rejects.toThrow()
		await setGroceryCheckedForUser(userId, line!.id, true, db)
		// Bought already, it can't take on more.
		await expect(join(userId)).rejects.toThrow()
		await setGroceryCheckedForUser(userId, line!.id, false, db)

		const [before] = await listGroceriesForUser(userId, db)
		expect(before).toMatchObject({ text: '1 onion', recipes: [{ id: pasta }] })

		await join(userId)

		const [after] = await listGroceriesForUser(userId, db)
		expect(after?.text).toBe('3 onions')
		expect(after?.recipes).toHaveLength(2)
		expect(after?.recipes).toContainEqual({
			id: soup,
			title: 'soup',
			made: false,
		})
	})

	test('keeps the id a list gave an item, so a tick right away lands', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const id = crypto.randomUUID()

		await addGroceriesForUser(userId, [{ id, text: 'milk' }], db)
		await setGroceryCheckedForUser(userId, id, true, db)

		const [milk] = await listGroceriesForUser(userId, db)
		expect(milk?.id).toBe(id)
		expect(milk?.checkedAt).not.toBeNull()
	})

	test('an add sent again changes nothing, and never marks another cook’s line', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const otherId = await seedUser(db)
		const recipeId = await seedRecipe(db, otherId, 'soup')
		const id = crypto.randomUUID()

		await addGroceriesForUser(userId, [{ id, text: 'milk' }], db)
		await setGroceryCheckedForUser(userId, id, true, db)
		await addGroceriesForUser(userId, [{ id, text: 'milk' }], db)
		await addGroceriesForUser(
			otherId,
			[{ id, text: 'milk', recipeIds: [recipeId] }],
			db,
		)
		// Nor by a second line for the same food, which goes by the first's id.
		await addGroceriesForUser(
			otherId,
			[
				{ id, text: 'milk' },
				{ text: 'MILK', recipeIds: [recipeId] },
			],
			db,
		)

		const list = await listGroceriesForUser(userId, db)

		expect(list).toHaveLength(1)
		expect(list[0]).toMatchObject({ id, recipes: [] })
		expect(list[0]?.checkedAt).toBeInstanceOf(Date)
	})

	test('a clear sent late leaves what was ticked or added since', async ({
		db,
	}) => {
		const userId = await seedUser(db)

		const [milk, eggs] = await addGroceriesForUser(
			userId,
			[{ text: 'milk' }, { text: 'eggs' }],
			db,
		)

		await setGroceryCheckedForUser(userId, milk!.id, true, db)
		await setGroceryCheckedForUser(userId, eggs!.id, true, db)
		await clearCheckedGroceriesForUser(userId, db, [milk!.id])

		const textsLeft = async () =>
			(await listGroceriesForUser(userId, db)).map((item) => item.text)

		expect(await textsLeft()).toEqual(['eggs'])

		await clearGroceriesForUser(userId, db, [milk!.id])
		expect(await textsLeft()).toEqual(['eggs'])
	})

	test('counts only the cook’s items still to buy', async ({ db }) => {
		const userId = await seedUser(db)
		const otherId = await seedUser(db)

		const [onion] = await addGroceriesForUser(
			userId,
			[{ text: 'onion' }, { text: 'milk' }, { text: 'paprika' }],
			db,
		)

		if (!onion) throw new Error('onion was not added')
		await addGroceriesForUser(otherId, [{ text: 'eggs' }], db)
		await setGroceryCheckedForUser(userId, onion.id, true, db)

		expect(await countWaitingGroceriesForUser(userId, db)).toBe(2)
	})

	test('puts a bought item back on the list when it is needed again', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const [onion] = await addGroceriesForUser(userId, [{ text: 'onion' }], db)

		if (!onion) throw new Error('onion was not added')

		await setGroceryCheckedForUser(userId, onion.id, true, db)
		const added = await addGroceriesForUser(userId, [{ text: 'onion' }], db)

		expect(added).toHaveLength(1)
	})

	test('checks, renames, removes and clears only the cook’s own items', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const otherId = await seedUser(db)

		const [first, second] = await addGroceriesForUser(
			userId,
			[{ text: 'onion' }, { text: 'milk' }],
			db,
		)

		if (!first || !second) throw new Error('items were not added')

		expect(
			await setGroceryCheckedForUser(otherId, first.id, true, db),
		).toBeNull()
		expect(
			(await setGroceryCheckedForUser(userId, first.id, true, db))?.item
				.checkedAt,
		).toBeInstanceOf(Date)

		const renamed = await renameGroceryForUser(userId, second.id, 'paprika', db)
		expect(renamed?.category).toBe('spices')

		await clearCheckedGroceriesForUser(userId, db)
		expect(
			(await listGroceriesForUser(userId, db)).map((item) => item.text),
		).toEqual(['paprika'])

		await deleteGroceryForUser(userId, second.id, db)
		expect(await listGroceriesForUser(userId, db)).toEqual([])
	})

	describe('clearing the cart puts away what the cook picked', () => {
		const levelOf = async (db: Database, userId: string, name: string) =>
			(await listPantryForUser(userId, db)).find((item) => item.name === name)
				?.level

		async function lines(db: Database, userId: string, texts: string[]) {
			const added = await addGroceriesForUser(
				userId,
				texts.map((text) => ({ text })),
				db,
			)

			if (added.length !== texts.length) throw new Error('lines were not added')

			return added
		}

		async function lowGarlic(db: Database, userId: string) {
			const [garlic] = await createPantryItemsForUser(
				userId,
				[{ name: 'garlic', category: 'vegetables' }],
				db,
			)

			if (!garlic) throw new Error('garlic was not kept')
			await setPantryItemLevelForUser(userId, garlic.id, 'low', db)
		}

		test('leaves the kitchen alone while things are only ticked', async ({
			db,
		}) => {
			const userId = await seedUser(db)
			await lowGarlic(db, userId)
			const [garlic, basil] = await lines(db, userId, ['garlic', 'basil'])

			await setGroceryCheckedForUser(userId, garlic!.id, true, db)
			await setGroceryCheckedForUser(userId, basil!.id, true, db)

			expect(await levelOf(db, userId, 'garlic')).toBe('low')
			expect(await levelOf(db, userId, 'basil')).toBeUndefined()
		})

		test('tops up and adds every ticked line, and leaves what is not ticked', async ({
			db,
		}) => {
			const userId = await seedUser(db)
			await lowGarlic(db, userId)

			const [garlic, basil, onion] = await lines(db, userId, [
				'garlic',
				'basil',
				'onion',
			])

			for (const line of [garlic, basil])
				await setGroceryCheckedForUser(userId, line!.id, true, db)

			const done = await clearCheckedGroceriesForUser(userId, db)

			expect(done).toMatchObject({ cleared: 2, restocked: 1, added: 1 })
			expect(await levelOf(db, userId, 'garlic')).toBe('plenty')
			expect(await levelOf(db, userId, 'basil')).toBe('plenty')
			// Not ticked, so it stays to buy.
			expect(await levelOf(db, userId, 'onion')).toBeUndefined()
			expect(
				(await listGroceriesForUser(userId, db)).map((item) => item.text),
			).toEqual([onion!.text])
		})

		test('takes a put-away back: the cart returns and the pantry stands as it did', async ({
			db,
		}) => {
			const userId = await seedUser(db)
			await lowGarlic(db, userId)

			const [garlic, basil] = await lines(db, userId, ['garlic', 'basil'])
			const pasta = await seedRecipe(db, userId, 'pasta')

			await addGroceriesForUser(
				userId,
				[{ text: 'garlic', recipeIds: [pasta] }],
				db,
			)

			for (const line of [garlic, basil])
				await setGroceryCheckedForUser(userId, line!.id, true, db)

			const { undo } = await clearCheckedGroceriesForUser(userId, db)
			expect(await levelOf(db, userId, 'garlic')).toBe('plenty')

			await restoreCartForUser(userId, undo, db)

			// Garlic is low again and basil, made by the put-away, is gone.
			expect(await levelOf(db, userId, 'garlic')).toBe('low')
			expect(await levelOf(db, userId, 'basil')).toBeUndefined()

			const back = await listGroceriesForUser(userId, db)
			expect(back.map((item) => item.text).sort()).toEqual(['basil', 'garlic'])
			expect(back.every((item) => item.checkedAt)).toBe(true)
			// The recipe that asked for garlic is still marked on it.
			expect(
				back
					.find((item) => item.text === 'garlic')
					?.recipes.map((r) => r.title),
			).toEqual(['pasta'])

			// Asked twice, it does not put the lines back twice, nor undo what
			// happened to the pantry since.
			await db
				.update(pantryItems)
				.set({ level: 'plenty' })
				.where(eq(pantryItems.userId, userId))
			await restoreCartForUser(userId, undo, db)
			expect(await listGroceriesForUser(userId, db)).toHaveLength(2)
			expect(await levelOf(db, userId, 'garlic')).toBe('plenty')

			// Nor bring back a line taken off since.
			await deleteGroceryForUser(userId, basil!.id, db)
			await restoreCartForUser(userId, undo, db)
			expect(await listGroceriesForUser(userId, db)).toHaveLength(1)
			expect(await levelOf(db, userId, 'garlic')).toBe('plenty')
		})

		test('still knows which recipe made a line once a put-away is taken back', async ({
			db,
		}) => {
			const userId = await seedUser(db)
			const pasta = await seedRecipe(db, userId, 'pasta')

			const [lemon] = await addGroceriesForUser(
				userId,
				[{ text: 'lemon', recipeIds: [pasta] }],
				db,
			)

			await setGroceryCheckedForUser(userId, lemon!.id, true, db)
			const { undo } = await clearCheckedGroceriesForUser(userId, db)
			await restoreCartForUser(userId, undo, db)
			await setGroceryCheckedForUser(userId, lemon!.id, false, db)

			expect((await recipeLinesForUser(userId, pasta, db)).going).toEqual([
				lemon!.id,
			])
		})

		test('clears the whole list into nowhere, and puts it back as it was', async ({
			db,
		}) => {
			const userId = await seedUser(db)
			const other = await seedUser(db)
			const pasta = await seedRecipe(db, userId, 'pasta')

			await addGroceriesForUser(
				userId,
				[{ text: 'lemon', recipeIds: [pasta] }],
				db,
			)
			const [basil] = await lines(db, userId, ['basil'])
			await lines(db, other, ['milk'])
			await setGroceryCheckedForUser(userId, basil!.id, true, db)

			const { undo } = await clearGroceriesForUser(userId, db)

			expect(await listGroceriesForUser(userId, db)).toEqual([])
			expect(await levelOf(db, userId, 'basil')).toBeUndefined()
			expect(await listGroceriesForUser(other, db)).toHaveLength(1)

			await restoreCartForUser(userId, undo, db)

			const back = await listGroceriesForUser(userId, db)

			const named = (text: string) => back.find((item) => item.text === text)

			expect(back).toHaveLength(2)
			expect(named('basil')?.checkedAt).toBeTruthy()
			expect(named('lemon')).toMatchObject({
				checkedAt: null,
				recipes: [{ title: 'pasta' }],
			})
		})

		test('makes one item of two lines for the same food', async ({ db }) => {
			const userId = await seedUser(db)

			const [plain, cloves] = await lines(db, userId, [
				'garlic',
				'2 cloves garlic',
			])

			await setGroceryCheckedForUser(userId, plain!.id, true, db)
			await setGroceryCheckedForUser(userId, cloves!.id, true, db)
			await clearCheckedGroceriesForUser(userId, db)

			expect(
				(await listPantryForUser(userId, db)).filter(
					(item) => item.name === 'garlic',
				),
			).toHaveLength(1)
		})
	})
})

describe('letting a recipe go', () => {
	test('takes only the lines it made that nothing else asks for', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')
		const soup = await seedRecipe(db, userId, 'soup')

		// Typed by hand first, then the chili added to it.
		await addGroceriesForUser(userId, [{ text: '1 can tomatoes' }], db)
		await addGroceriesForUser(
			userId,
			[
				{ text: '1 bunch cilantro', recipeIds: [chili] },
				{ text: '1 can tomatoes', recipeIds: [chili] },
				{ text: '1 onion', recipeIds: [chili] },
				{ text: '1 lime', recipeIds: [chili] },
			],
			db,
		)
		// The soup wants an onion too.
		await addGroceriesForUser(
			userId,
			[{ text: '1 onion', recipeIds: [soup] }],
			db,
		)

		// The lime is in the cart already.
		const lime = (await listGroceriesForUser(userId, db)).find(
			(line) => line.text === '1 lime',
		)

		if (!lime) throw new Error('lime was not added')
		await setGroceryCheckedForUser(userId, lime.id, true, db)

		const lines = await recipeLinesForUser(userId, chili, db)

		expect(lines.going).toHaveLength(1)

		await leaveRecipeForUser(userId, chili, lines, db)

		const left = await listGroceriesForUser(userId, db)

		expect(
			left
				.map((line) => [line.text, line.recipes.map((r) => r.id)])
				.sort(([a], [b]) => String(a).localeCompare(String(b))),
		).toEqual([
			['1 can tomatoes', []],
			['1 lime', [chili]],
			['1 onion', [soup]],
		])
	})

	test('keeps a line another recipe took up after it was found', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const chili = await seedRecipe(db, userId, 'chili')
		const soup = await seedRecipe(db, userId, 'soup')

		await addGroceriesForUser(
			userId,
			[{ text: '1 onion', recipeIds: [chili] }],
			db,
		)

		const lines = await recipeLinesForUser(userId, chili, db)

		// Before the chili goes, the soup asks for the onion too.
		await addGroceriesForUser(
			userId,
			[{ text: '1 onion', recipeIds: [soup] }],
			db,
		)
		await leaveRecipeForUser(userId, chili, lines, db)

		const left = await listGroceriesForUser(userId, db)

		expect(left.map((line) => line.recipes.map((r) => r.id))).toEqual([[soup]])
	})
})
