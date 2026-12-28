import {
	describe,
	expect,
	test,
	type Database,
} from '@tests/support/fixtures/db'
import { and, eq } from 'drizzle-orm'

import { groceryItems, user } from '@/db/schema'

import { addGroceriesForUser, setGroceryCheckedForUser } from './repository'
import {
	getGroceryShareForUser,
	readSharedGroceries,
	shareGroceriesForUser,
	stopSharingGroceriesForUser,
} from './sharing'

async function seedUser(db: Database, name = 'Test Cook') {
	const id = crypto.randomUUID()
	await db.insert(user).values({
		id,
		name,
		email: `${id}@example.com`,
		createdAt: new Date(),
		updatedAt: new Date(),
	})

	return id
}

const tokenOf = (path: string) => path.split('/').at(-1)!

describe('grocery sharing', () => {
	test('shares under a readable handle and keeps the same link', async ({
		db,
	}) => {
		const userId = await seedUser(db, 'Sam Cook')

		expect(await getGroceryShareForUser(userId, db)).toBeNull()

		const first = await shareGroceriesForUser(userId, db)

		expect(first.path).toMatch(/^\/sam-cook\/groceries\/[\w-]{22}$/)
		expect(first.lastOpenedAt).toBeNull()
		expect((await shareGroceriesForUser(userId, db)).path).toBe(first.path)
	})

	test('a stopped link never works again, even after sharing anew', async ({
		db,
	}) => {
		const userId = await seedUser(db)
		const stopped = tokenOf((await shareGroceriesForUser(userId, db)).path)

		await stopSharingGroceriesForUser(userId, db)

		expect(await getGroceryShareForUser(userId, db)).toBeNull()
		expect(await readSharedGroceries(stopped, null, db)).toBeNull()

		const again = tokenOf((await shareGroceriesForUser(userId, db)).path)

		expect(again).not.toBe(stopped)
		expect(await readSharedGroceries(stopped, null, db)).toBeNull()
		expect(await readSharedGroceries(again, null, db)).not.toBeNull()
	})

	test('shows only the cook’s list, read-only, without its recipes', async ({
		db,
	}) => {
		const userId = await seedUser(db, 'Sam Cook')
		const otherId = await seedUser(db)
		await addGroceriesForUser(
			userId,
			[{ text: 'onions' }, { text: 'milk' }],
			db,
		)
		await addGroceriesForUser(otherId, [{ text: 'secret snacks' }], db)

		const [onions] = await db
			.select({ id: groceryItems.id })
			.from(groceryItems)
			.where(
				and(eq(groceryItems.userId, userId), eq(groceryItems.text, 'onions')),
			)

		await setGroceryCheckedForUser(userId, onions!.id, true, db)

		const token = tokenOf((await shareGroceriesForUser(userId, db)).path)
		const list = await readSharedGroceries(token, null, db)

		expect(list?.displayName).toBe('Sam Cook')
		expect(list?.items.map(({ text, inCart }) => ({ text, inCart }))).toEqual([
			{ text: 'onions', inCart: true },
			{ text: 'milk', inCart: false },
		])
		expect(Object.keys(list!.items[0]!).sort()).toEqual(
			['brand', 'category', 'id', 'inCart', 'text'].sort(),
		)
	})

	test('notes when someone else opens it, not the cook', async ({ db }) => {
		const userId = await seedUser(db)
		const token = tokenOf((await shareGroceriesForUser(userId, db)).path)

		await readSharedGroceries(token, userId, db)
		expect((await getGroceryShareForUser(userId, db))?.lastOpenedAt).toBeNull()

		await readSharedGroceries(token, null, db)
		expect(
			(await getGroceryShareForUser(userId, db))?.lastOpenedAt,
		).toBeInstanceOf(Date)
	})

	test('a made-up token finds nothing', async ({ db }) => {
		expect(
			await readSharedGroceries('AAAAAAAAAAAAAAAAAAAAAA', null, db),
		).toBeNull()
	})
})
