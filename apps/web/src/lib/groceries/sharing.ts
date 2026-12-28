import { asc, eq } from 'drizzle-orm'

import { type Database, getDb } from '@/db/connection'
import { groceryItems, groceryShares, sharingProfiles } from '@/db/schema'
import { ensureSharingProfile } from '@/lib/sharing/repository'

// 128 random bits, URL-safe: the whole of what keeps a shared list private.
// The handle in front of it only makes the address readable.
function newToken() {
	return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString(
		'base64url',
	)
}

// The cook's link, as a path, or null while the list isn't shared.
export async function getGroceryShareForUser(
	userId: string,
	database: Database = getDb(),
) {
	const [share] = await database
		.select({
			handle: sharingProfiles.handle,
			token: groceryShares.token,
			lastOpenedAt: groceryShares.lastOpenedAt,
		})
		.from(groceryShares)
		.innerJoin(
			sharingProfiles,
			eq(sharingProfiles.userId, groceryShares.userId),
		)
		.where(eq(groceryShares.userId, userId))

	if (!share) return null

	return {
		path: `/${share.handle}/groceries/${share.token}`,
		lastOpenedAt: share.lastOpenedAt,
	}
}

// Shares the list, or keeps the link it already has. A cook needs a handle for
// the address, so one is made from their name if they have none yet.
export async function shareGroceriesForUser(
	userId: string,
	database: Database = getDb(),
) {
	await database.transaction(async (tx) => {
		await ensureSharingProfile(userId, tx)
		await tx
			.insert(groceryShares)
			.values({ userId, token: newToken(), createdAt: new Date() })
			.onConflictDoNothing()
	})

	return (await getGroceryShareForUser(userId, database))!
}

// Stopping deletes the link outright: sharing again never brings it back.
export async function stopSharingGroceriesForUser(
	userId: string,
	database: Database = getDb(),
) {
	await database.delete(groceryShares).where(eq(groceryShares.userId, userId))
}

// The list behind a link, read-only: what to buy, its brand and aisle, and
// whether it's in the cart. Not which recipes asked for it, nor anything else
// of the cook's. Null for a stopped or made-up link, the same either way.
export async function readSharedGroceries(
	token: string,
	viewerId: string | null,
	database: Database = getDb(),
) {
	const [share] = await database
		.select({
			userId: groceryShares.userId,
			handle: sharingProfiles.handle,
			displayName: sharingProfiles.displayName,
		})
		.from(groceryShares)
		.innerJoin(
			sharingProfiles,
			eq(sharingProfiles.userId, groceryShares.userId),
		)
		.where(eq(groceryShares.token, token))

	if (!share) return null

	// The cook checking their own link doesn't count as it getting around.
	if (viewerId !== share.userId)
		await database
			.update(groceryShares)
			.set({ lastOpenedAt: new Date() })
			.where(eq(groceryShares.token, token))

	const items = await database
		.select({
			id: groceryItems.id,
			text: groceryItems.text,
			brand: groceryItems.brand,
			category: groceryItems.category,
			checkedAt: groceryItems.checkedAt,
		})
		.from(groceryItems)
		.where(eq(groceryItems.userId, share.userId))
		.orderBy(asc(groceryItems.createdAt))

	return {
		handle: share.handle,
		displayName: share.displayName,
		items: items.map(({ checkedAt, ...item }) => ({
			...item,
			inCart: checkedAt !== null,
		})),
	}
}
