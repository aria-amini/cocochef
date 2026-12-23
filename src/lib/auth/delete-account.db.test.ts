import { test, type Database } from '@tests/support/fixtures/db'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, vi } from 'vite-plus/test'

import { photoCleanups, recipes, user } from '@/db/schema'
import {
	createRecipeForUser,
	deleteRecipeForUser,
	listShelfForUser,
	saveRecipeForUser,
} from '@/lib/recipes/repository'
import { saveSharingProfile, setRecipeShare } from '@/lib/sharing/repository'

const deleteUserFiles = vi.hoisted(() =>
	vi.fn<(userId: string, keep: Set<string | null>) => Promise<void>>(),
)

vi.mock('@/lib/s3', () => ({ deleteUserFiles }))

import { cleanUpPhotos, deleteAccount } from './delete-account'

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

// The photos each run was told to spare, for one account.
const spared = (userId: string) =>
	deleteUserFiles.mock.calls
		.filter(([id]) => id === userId)
		.map(([, keep]) => [...keep])

const waiting = (db: Database, userId: string) =>
	db.select().from(photoCleanups).where(eq(photoCleanups.userId, userId))

describe('deleting an account', () => {
	afterEach(() => {
		vi.useRealTimers()
		deleteUserFiles.mockReset()
	})

	test('takes everything but the copies savers keep, and their photo', async ({
		db,
	}) => {
		const writer = await seedUser(db)
		const saver = await seedUser(db)
		const photo = `recipes/${writer}-soup`

		const soup = await createRecipeForUser(
			writer,
			{ title: 'soup', imageUrl: photo },
			db,
		)

		await createRecipeForUser(
			writer,
			{ title: 'secret', imageUrl: `recipes/${writer}-secret` },
			db,
		)
		await saveSharingProfile(
			writer,
			{ handle: 'gone-cook', displayName: 'Gone Cook' },
			db,
		)
		await setRecipeShare(
			writer,
			{ recipeId: soup!.id, visibility: 'public' },
			db,
		)
		await saveRecipeForUser(saver, soup!.id, db)

		await deleteAccount(writer, db)

		await expect(
			db.select().from(user).where(eq(user.id, writer)),
		).resolves.toEqual([])
		await expect(
			db.select().from(recipes).where(eq(recipes.userId, writer)),
		).resolves.toEqual([])

		const { recipes: shelf } = await listShelfForUser(saver, db)
		expect(shelf).toMatchObject([{ title: 'soup', imageUrl: photo }])

		await cleanUpPhotos(db)
		expect(spared(writer)).toEqual([[photo]])

		// Once the last copy goes, so does the photo.
		await deleteRecipeForUser(saver, shelf[0]!.id, db)
		await cleanUpPhotos(db)
		expect(spared(writer)).toEqual([[photo], []])
	})

	test('looks again until storage answers and no late upload can land', async ({
		db,
	}) => {
		const cook = await seedUser(db)
		await deleteAccount(cook, db)

		let down = true
		deleteUserFiles.mockImplementation(async () => {
			if (down) throw new Error('storage is down')
		})

		await cleanUpPhotos(db)
		down = false
		await cleanUpPhotos(db)
		expect(spared(cook)).toHaveLength(2)
		await expect(waiting(db, cook)).resolves.toHaveLength(1)

		vi.useFakeTimers({ now: Date.now() + 61 * 60 * 1000, toFake: ['Date'] })
		down = true
		await cleanUpPhotos(db)
		await expect(waiting(db, cook)).resolves.toHaveLength(1)

		down = false
		await cleanUpPhotos(db)
		await expect(waiting(db, cook)).resolves.toEqual([])
	})
})
