import { test, type Database } from '@tests/support/fixtures/db'
import { eq, sql } from 'drizzle-orm'
import { afterEach, describe, expect, vi } from 'vite-plus/test'

import {
	cookingProgress,
	cookPlans,
	photoCleanups,
	recipes,
	recipeShares,
	shelfRecipes,
	user,
} from '@/db/schema'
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

	test('a second delete, as from another tab, finds nothing to do', async ({
		db,
	}) => {
		const cook = await seedUser(db)

		await Promise.all([deleteAccount(cook, db), deleteAccount(cook, db)])
		await expect(waiting(db, cook)).resolves.toHaveLength(1)
	})

	test('looks once more when the last late upload could land mid-look', async ({
		db,
	}) => {
		const cook = await seedUser(db)
		await deleteAccount(cook, db)

		vi.useFakeTimers({ now: Date.now() + 59 * 60 * 1000, toFake: ['Date'] })
		deleteUserFiles.mockImplementation(async (id) => {
			if (id === cook) vi.setSystemTime(Date.now() + 2 * 60 * 1000)
		})

		await cleanUpPhotos(db)
		await expect(waiting(db, cook)).resolves.toHaveLength(1)
		await cleanUpPhotos(db)
		await expect(waiting(db, cook)).resolves.toEqual([])
	})

	// What another session has written but not yet committed when the delete
	// arrives, which has to wait for it.
	async function deleteDuring(
		db: Database,
		writer: string,
		write: (
			tx: Pick<Database, 'insert' | 'update' | 'delete'>,
		) => Promise<void>,
	) {
		let deleting: Promise<void> | undefined

		await db.transaction(async (tx) => {
			await write(tx)
			deleting = deleteAccount(writer, db)
			await vi.waitFor(async () => {
				const { rows } = await db.execute(
					sql`select 1 from pg_locks where not granted`,
				)

				expect(rows).toHaveLength(1)
			})
		})
		await deleting
	}

	test('leaves a copy of a recipe published and saved as it goes', async ({
		db,
	}) => {
		const writer = await seedUser(db)
		const saver = await seedUser(db)
		await saveSharingProfile(
			writer,
			{ handle: 'late-cook', displayName: 'Late Cook' },
			db,
		)

		await deleteDuring(db, writer, async (tx) => {
			const now = new Date()
			await tx.insert(recipes).values({
				id: 'late',
				userId: writer,
				title: 'late',
				createdAt: now,
				finalizedAt: now,
			})
			await tx.insert(recipeShares).values({
				id: 'late',
				userId: writer,
				recipeId: 'late',
				slug: 'late',
				visibility: 'public',
				token: 'late',
				createdAt: now,
			})
			await tx
				.insert(shelfRecipes)
				.values({ id: 'late', userId: saver, recipeId: 'late', addedAt: now })
		})

		await expect(listShelfForUser(saver, db)).resolves.toMatchObject({
			recipes: [{ title: 'late' }],
		})
	})

	test('leaves no copy with a cook who takes it off their shelf as it goes', async ({
		db,
	}) => {
		const writer = await seedUser(db)
		const saver = await seedUser(db)
		const soup = await createRecipeForUser(writer, { title: 'soup' }, db)
		await saveSharingProfile(
			writer,
			{ handle: 'left-cook', displayName: 'Left Cook' },
			db,
		)
		await setRecipeShare(
			writer,
			{ recipeId: soup!.id, visibility: 'public' },
			db,
		)
		await saveRecipeForUser(saver, soup!.id, db)

		await deleteDuring(db, writer, async (tx) => {
			await tx.delete(shelfRecipes).where(eq(shelfRecipes.userId, saver))
		})

		await expect(
			db.select().from(recipes).where(eq(recipes.userId, saver)),
		).resolves.toEqual([])
	})

	test('follows a cook who resumes or drops it as it goes', async ({ db }) => {
		const writer = await seedUser(db)
		const resumer = await seedUser(db)
		const dropper = await seedUser(db)
		const pho = await createRecipeForUser(writer, { title: 'pho' }, db)
		await saveSharingProfile(
			writer,
			{ handle: 'pho-gone', displayName: 'Pho Gone' },
			db,
		)
		await setRecipeShare(
			writer,
			{ recipeId: pho!.id, visibility: 'public' },
			db,
		)
		await db.insert(cookingProgress).values({
			userId: resumer,
			recipeId: pho!.id,
			active: false,
			checked: [],
			content: '[]',
			updatedAt: new Date(),
		})
		await db
			.insert(cookPlans)
			.values({ userId: dropper, recipeId: pho!.id, skipped: [] })

		await deleteDuring(db, writer, async (tx) => {
			await tx
				.update(cookingProgress)
				.set({ active: true })
				.where(eq(cookingProgress.userId, resumer))
			await tx.delete(cookPlans).where(eq(cookPlans.userId, dropper))
		})

		await expect(listShelfForUser(resumer, db)).resolves.toMatchObject({
			recipes: [{ title: 'pho' }],
		})
		await expect(listShelfForUser(dropper, db)).resolves.toMatchObject({
			recipes: [],
		})
	})
})
