import { describe, expect, test } from '@tests/support/fixtures/db'
import { eq } from 'drizzle-orm'

import {
	cookedMeals,
	cookingProgress,
	cookPlans,
	groceryItemRecipes,
	groceryShares,
	pantryItems,
	recipes,
	shelfRecipes,
	user,
} from '@/db/schema'
import {
	addGroceriesForUser,
	listGroceriesForUser,
} from '@/lib/groceries/repository'
import {
	createPantryItemsForUser,
	listPantryForUser,
} from '@/lib/pantry/repository'
import { createRecipeForUser, listShelfForUser } from '@/lib/recipes/repository'

import { moveGuest } from './move-guest'

type Db = Parameters<typeof moveGuest>[2] & {}

async function cook(db: Db, isAnonymous = false) {
	const id = crypto.randomUUID()

	await db.insert(user).values({
		id,
		name: 'cook',
		email: `${id}@example.com`,
		isAnonymous,
		createdAt: new Date(),
		updatedAt: new Date(),
	})

	return id
}

// A recipe from the web, which belongs to nobody.
async function webRecipe(db: Db) {
	const id = crypto.randomUUID()

	await db.insert(recipes).values({
		id,
		title: 'chili',
		sourceUrl: `https://example.com/${id}`,
		createdAt: new Date(),
		finalizedAt: new Date(),
	})

	return id
}

const save = (db: Db, userId: string, recipeId: string, notes?: string) =>
	db.insert(shelfRecipes).values({
		id: crypto.randomUUID(),
		userId,
		recipeId,
		notes,
		addedAt: new Date(),
	})

describe('a guest signing up', () => {
	test('takes everything they made to the new account', async ({ db }) => {
		const [guest, account, other] = [
			await cook(db, true),
			await cook(db),
			await cook(db),
		]

		const recipe = await createRecipeForUser(guest, { title: 'soup' }, db)
		const recipeId = recipe!.id

		await createPantryItemsForUser(
			guest,
			[{ name: 'carrots', category: 'vegetables' }],
			db,
		)
		await createPantryItemsForUser(
			other,
			[{ name: 'rice', category: 'grains' }],
			db,
		)
		await addGroceriesForUser(
			guest,
			[{ text: 'milk', recipeIds: [recipeId] }],
			db,
		)

		const at = new Date()

		await db
			.insert(cookPlans)
			.values({ userId: guest, recipeId, skipped: ['salt'] })
		await db.insert(cookingProgress).values({
			userId: guest,
			recipeId,
			active: true,
			checked: ['s0'],
			content: '',
			updatedAt: at,
		})
		await db
			.insert(cookedMeals)
			.values({ id: crypto.randomUUID(), userId: guest, recipeId })
		await db
			.insert(groceryShares)
			.values({ userId: guest, token: 'sent', createdAt: at })

		await moveGuest(guest, account, db)

		const shelf = await listShelfForUser(account, db)
		expect(shelf.recipes.map(({ id }) => id)).toEqual([recipeId])

		const [line] = await listGroceriesForUser(account, db)
		expect(line?.text).toBe('milk')
		expect(line?.recipes.map(({ id }) => id)).toEqual([recipeId])

		for (const table of [
			pantryItems,
			cookPlans,
			cookingProgress,
			cookedMeals,
			groceryShares,
		])
			expect(
				await db.select().from(table).where(eq(table.userId, account)),
			).toHaveLength(1)

		expect(await listPantryForUser(other, db)).toHaveLength(1)
		expect(await db.select().from(user).where(eq(user.id, guest))).toEqual([])
	})
})

describe('a guest signing in to an account with a kitchen', () => {
	test('adds to it without doubling what both have', async ({ db }) => {
		const [guest, account] = [await cook(db, true), await cook(db)]
		const both = await webRecipe(db)
		const noted = await webRecipe(db)

		await save(db, account, both)
		await save(db, guest, both, 'less salt')
		await save(db, account, noted, 'mine')
		await save(db, guest, noted, 'a guest’s')

		// The guest said more lately how much milk is left; the account, eggs.
		const food = (
			userId: string,
			name: string,
			level: 'low' | 'plenty',
			day: string,
		) => ({
			id: crypto.randomUUID(),
			userId,
			name,
			level,
			category: 'dairy' as const,
			createdAt: new Date(day),
			confirmedAt: new Date(day),
		})

		await db
			.insert(pantryItems)
			.values([
				food(account, 'milk', 'plenty', '2027-01-01'),
				food(guest, 'Milk', 'low', '2027-01-02'),
				food(account, 'eggs', 'plenty', '2027-01-02'),
				food(guest, 'eggs', 'low', '2027-01-01'),
				food(guest, 'butter', 'low', '2027-01-01'),
			])

		await addGroceriesForUser(account, [{ text: 'onions' }], db)
		await addGroceriesForUser(
			guest,
			[{ text: 'onions', recipeIds: [both] }, { text: 'limes' }],
			db,
		)

		const stove = (
			userId: string,
			recipeId: string,
			step: string,
			day: string,
		) => ({
			userId,
			recipeId,
			active: true,
			checked: [step],
			content: '',
			updatedAt: new Date(day),
		})

		await db
			.insert(cookingProgress)
			.values([
				stove(account, both, 's0', '2027-01-01'),
				stove(guest, both, 's1', '2027-01-02'),
				stove(account, noted, 's2', '2027-01-02'),
				stove(guest, noted, 's3', '2027-01-01'),
			])
		await db.insert(cookPlans).values([
			{ userId: account, recipeId: both, skipped: ['salt'] },
			{ userId: guest, recipeId: both, skipped: [] },
		])
		await db.insert(groceryShares).values([
			{ userId: account, token: 'accounts', createdAt: new Date() },
			{ userId: guest, token: 'guests', createdAt: new Date() },
		])

		await moveGuest(guest, account, db)

		const shelf = await db
			.select()
			.from(shelfRecipes)
			.where(eq(shelfRecipes.userId, account))

		expect(
			Object.fromEntries(shelf.map((row) => [row.recipeId, row.notes])),
		).toEqual({ [both]: 'less salt', [noted]: 'mine' })

		const pantry = await listPantryForUser(account, db)
		expect(
			pantry.map(({ name, level }) => `${name.toLowerCase()} ${level}`).sort(),
		).toEqual(['butter low', 'eggs plenty', 'milk low'])

		const lines = await listGroceriesForUser(account, db)
		expect(lines.map(({ text }) => text).sort()).toEqual(['limes', 'onions'])

		const onions = lines.find(({ text }) => text === 'onions')

		// Taking the recipe off the list must leave the line the account had.
		expect(
			await db
				.select()
				.from(groceryItemRecipes)
				.where(eq(groceryItemRecipes.itemId, onions!.id)),
		).toEqual([{ itemId: onions!.id, recipeId: both, made: false }])

		const stoves = await db
			.select()
			.from(cookingProgress)
			.where(eq(cookingProgress.userId, account))

		expect(
			Object.fromEntries(stoves.map((row) => [row.recipeId, row.checked])),
		).toEqual({ [both]: ['s1'], [noted]: ['s2'] })

		expect(
			await db.select().from(cookPlans).where(eq(cookPlans.userId, account)),
		).toMatchObject([{ skipped: ['salt'] }])
		expect(
			await db
				.select()
				.from(groceryShares)
				.where(eq(groceryShares.userId, account)),
		).toMatchObject([{ token: 'accounts' }])
	})
})
