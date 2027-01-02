import {
	describe,
	expect,
	test,
	type Database,
} from '@tests/support/fixtures/db'
import { eq } from 'drizzle-orm'

import { pantryItems, user } from '@/db/schema'

import {
	createPantryItemForUser,
	createPantryItemsForUser,
	deletePantryItemForUser,
	keepPantryItemForUser,
	listPantryForUser,
	restockPantryForUser,
	restorePantryItemForUser,
	setPantryItemCountForUser,
	setPantryItemLevelForUser,
} from './repository'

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

describe('pantry', () => {
	test('creates items and lists them in the order they were added', async ({
		db,
	}) => {
		const userId = await seedUser(db)

		const carrots = await createPantryItemForUser(
			userId,
			{ name: 'carrots', quantity: 7, category: 'vegetables' },
			db,
		)

		await createPantryItemForUser(
			userId,
			{ name: 'salt', quantity: 1, category: 'spices' },
			db,
		)
		expect(carrots?.quantity).toBe(7)

		const items = await listPantryForUser(userId, db)
		expect(items).toHaveLength(2)
		expect(items[0]?.category).toBe('vegetables')
		expect(items[1]?.category).toBe('spices')
	})

	test('starts with plenty, and keeps a level or a count', async ({ db }) => {
		const userId = await seedUser(db)

		const salt = await createPantryItemForUser(
			userId,
			{ name: 'salt', category: 'spices' },
			db,
		)

		const eggs = await createPantryItemForUser(
			userId,
			{ name: 'eggs', quantity: 12, category: 'dairy' },
			db,
		)

		if (!salt || !eggs) throw new Error('items were not created')

		expect(salt).toMatchObject({ level: 'plenty', quantity: null })
		expect(
			await setPantryItemLevelForUser(userId, salt.id, 'low', db),
		).toMatchObject({ level: 'low', quantity: null })

		// A count says the level: three of a dozen eggs is running low.
		expect(
			await setPantryItemCountForUser(userId, eggs.id, 3, db),
		).toMatchObject({ level: 'low', quantity: 3 })
		expect(
			await setPantryItemCountForUser(userId, eggs.id, 0, db),
		).toMatchObject({ level: 'out', quantity: 0 })

		// Some again after none: how many is no longer known.
		expect(
			await setPantryItemLevelForUser(userId, eggs.id, 'plenty', db),
		).toMatchObject({ level: 'plenty', quantity: null })

		// A count kept stays when the cook says low; out is none left.
		await setPantryItemCountForUser(userId, eggs.id, 6, db)
		expect(
			await setPantryItemLevelForUser(userId, eggs.id, 'low', db),
		).toMatchObject({ level: 'low', quantity: 6 })
		expect(
			await setPantryItemLevelForUser(userId, eggs.id, 'out', db),
		).toMatchObject({ level: 'out', quantity: 0 })

		for (const count of [-3, 1.5, 10000]) {
			await expect(
				setPantryItemCountForUser(userId, eggs.id, count, db),
			).rejects.toThrow()
		}
	})

	test('adds many items in one batch', async ({ db }) => {
		const userId = await seedUser(db)

		const created = await createPantryItemsForUser(
			userId,
			[
				{ name: 'cumin', quantity: 1, category: 'spices' },
				{ name: ' paprika ', quantity: 1, category: 'spices' },
				{ name: 'eggs', quantity: 12, category: 'dairy' },
			],
			db,
		)

		expect(created.map((item) => item.name)).toEqual([
			'cumin',
			'paprika',
			'eggs',
		])
		expect(
			(await listPantryForUser(userId, db)).map((item) => item.name),
		).toEqual(['cumin', 'paprika', 'eggs'])

		await expect(createPantryItemsForUser(userId, [], db)).rejects.toThrow()
		await expect(
			createPantryItemsForUser(
				userId,
				[
					{ name: 'salt', quantity: 1, category: 'spices' },
					{ name: '', quantity: 1, category: 'spices' },
				],
				db,
			),
		).rejects.toThrow()
		expect(await listPantryForUser(userId, db)).toHaveLength(3)
	})

	test('scopes the pantry to the user', async ({ db }) => {
		const userId = await seedUser(db)

		const item = await createPantryItemForUser(
			userId,
			{ name: 'carrots', quantity: 2, category: 'vegetables' },
			db,
		)

		if (!item) throw new Error('item was not created')

		expect(await listPantryForUser('user-2', db)).toHaveLength(0)
		expect(await setPantryItemCountForUser('user-2', item.id, 9, db)).toBeNull()
		expect(
			await setPantryItemLevelForUser('user-2', item.id, 'out', db),
		).toBeNull()
		expect(await deletePantryItemForUser('user-2', item.id, db)).toBeNull()
		expect(await listPantryForUser(userId, db)).toHaveLength(1)
	})

	test('deletes owned items', async ({ db }) => {
		const userId = await seedUser(db)

		const item = await createPantryItemForUser(
			userId,
			{ name: 'milk', quantity: 1, category: 'dairy' },
			db,
		)

		if (!item) throw new Error('item was not created')

		const deleted = await deletePantryItemForUser(userId, item.id, db)
		expect(deleted?.id).toBe(item.id)
		expect(await listPantryForUser(userId, db)).toHaveLength(0)

		// Undo puts it back as it was: its id, count and dates.
		await restorePantryItemForUser(
			userId,
			{
				id: item.id,
				name: item.name,
				category: item.category,
				level: item.level,
				quantity: item.quantity,
				createdAt: item.createdAt,
				confirmedAt: item.confirmedAt,
				boughtAt: item.boughtAt,
			},
			db,
		)
		expect(await listPantryForUser(userId, db)).toEqual([item])

		// So does undoing that it ran out, for its owner only.
		await setPantryItemLevelForUser(userId, item.id, 'out', db)
		const back = { ...item, spriteKey: undefined }
		const other = await seedUser(db)
		expect(await restorePantryItemForUser(other, back, db)).toBeNull()
		await restorePantryItemForUser(userId, back, db)
		expect(await listPantryForUser(userId, db)).toEqual([item])
	})

	test('takes back food said to be still there, dates and all', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const bought = new Date('2026-01-01T12:00:00Z')

		const made = await createPantryItemForUser(
			userId,
			{ name: 'lemons', category: 'fruit' },
			db,
		)

		if (!made) throw new Error('lemons were not added')

		const [old] = await db
			.update(pantryItems)
			.set({ boughtAt: bought, confirmedAt: bought })
			.where(eq(pantryItems.id, made.id))
			.returning()

		const kept = await keepPantryItemForUser(userId, made.id, db)

		if (!old || !kept) throw new Error('lemons were not seeded')

		const was = { ...old, spriteKey: undefined }
		await restorePantryItemForUser(
			userId,
			{ ...was, over: kept.confirmedAt },
			db,
		)
		expect(await listPantryForUser(userId, db)).toEqual([old])

		// Changed again since, it's left alone.
		const out = await setPantryItemLevelForUser(userId, made.id, 'out', db)
		await restorePantryItemForUser(
			userId,
			{ ...was, over: kept.confirmedAt },
			db,
		)
		expect(await listPantryForUser(userId, db)).toEqual([out])
	})

	test('keeps each rice bought by its own name', async ({ db }) => {
		const userId = await seedUser(db)

		await createPantryItemForUser(
			userId,
			{ name: 'basmati rice', category: 'grains', level: 'out' },
			db,
		)

		await restockPantryForUser(
			userId,
			['arborio rice', 'carnaroli rice', 'jasmine rice', 'rice'].map(
				(name) => ({ text: `1 bag ${name}`, category: 'grains' as const }),
			),
			db,
		)

		const kept = await listPantryForUser(userId, db)

		expect(
			Object.fromEntries(kept.map((item) => [item.name, item.level])),
		).toEqual({
			'basmati rice': 'out',
			'arborio rice': 'plenty',
			'carnaroli rice': 'plenty',
			'jasmine rice': 'plenty',
			rice: 'plenty',
		})
	})

	test('puts shopping away: tops up what is kept, adds the rest', async ({
		db,
	}) => {
		const userId = await seedUser(db)

		const garlic = await createPantryItemForUser(
			userId,
			{ name: 'garlic', category: 'vegetables', level: 'out' },
			db,
		)

		expect(
			await restockPantryForUser(
				userId,
				[
					{ text: '1 head garlic', category: 'vegetables' },
					{ text: '2 lb bone-in short ribs', category: 'meat' },
					{ text: '1 can chickpeas', category: 'cans' },
					{ text: 'chickpeas', category: 'cans' },
				],
				db,
			),
		).toMatchObject({ restocked: 1, added: 2 })

		const items = await listPantryForUser(userId, db)

		expect(items.find((item) => item.id === garlic?.id)?.level).toBe('plenty')
		expect(items.map((item) => [item.name, item.category])).toEqual([
			['garlic', 'vegetables'],
			['short ribs', 'meat'],
			['chickpeas', 'cans'],
		])
	})
})
