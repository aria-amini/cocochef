import * as Sentry from '@sentry/tanstackstart-react'
import { eq, like } from 'drizzle-orm'

import { type Database, getDb } from '@/db/connection'
import { photoCleanups, recipes, user } from '@/db/schema'
import { leaveCopiesWithSavers } from '@/lib/recipes/repository'
import { deleteUserFiles } from '@/lib/s3'

// An upload allowed just before the account went can still land after it. Its
// link lasts 15 minutes, and a cached session can ask for one for 5 more.
const lateUploads = 60 * 60 * 1000

// Everything an account has cascades from its user row, but for its photos,
// which are in storage, and copies of its published recipes, which stay with
// whoever saved them. All of it happens or none does.
export async function deleteAccount(
	userId: string,
	database: Database = getDb(),
) {
	await database.transaction(async (tx) => {
		// Locked first, so no recipe is added once the copies are made.
		const [going] = await tx
			.select({ id: user.id })
			.from(user)
			.where(eq(user.id, userId))
			.for('update')

		// Another tab got here first.
		if (!going) return
		await leaveCopiesWithSavers(tx, userId)
		await tx.insert(photoCleanups).values({ userId, deletedAt: new Date() })
		await tx.delete(user).where(eq(user.id, userId))
	})
}

// Deletes the photos of deleted accounts, except those another cook's copy of
// a recipe still shows. An account is done once nothing shows its photos and
// no late upload can add one; until then every run looks again.
export async function cleanUpPhotos(database: Database = getDb()) {
	for (const { userId, deletedAt } of await database
		.select()
		.from(photoCleanups)) {
		try {
			// Judged before looking, as an upload can land while this looks.
			const settled = Date.now() - deletedAt.getTime() > lateUploads

			const shown = await database
				.select({ image: recipes.imageUrl })
				.from(recipes)
				.where(like(recipes.imageUrl, `recipes/${userId}-%`))

			await deleteUserFiles(userId, new Set(shown.map(({ image }) => image)))

			if (!shown.length && settled)
				await database
					.delete(photoCleanups)
					.where(eq(photoCleanups.userId, userId))
		} catch (error) {
			Sentry.captureException(error)
		}
	}
}
