import { sql, and, asc, desc, eq, isNotNull, isNull, or } from 'drizzle-orm'
import { z } from 'zod'

import { getDb, type Database } from '@/db/connection'
import {
	recipeIngredients,
	recipes,
	recipeShares,
	recipeSteps,
	sharingProfiles,
	user,
	webRecipeLinks,
} from '@/db/schema'

import {
	publishingInput,
	recipeShareInput,
	sharingProfileInput,
	sharingSlug,
} from './schema'

type SharingDatabase =
	| Database
	| Parameters<Parameters<Database['transaction']>[0]>[0]

export async function getSharingProfile(
	userId: string,
	database: SharingDatabase = getDb(),
) {
	const [profile] = await database
		.select()
		.from(sharingProfiles)
		.where(eq(sharingProfiles.userId, userId))

	return profile ?? null
}

// A gallery is public only once a recipe the cook made is in it.
export async function hasPublicRecipe(
	userId: string,
	database: SharingDatabase = getDb(),
) {
	const [row] = await database
		.select({ id: recipeShares.id })
		.from(recipeShares)
		.innerJoin(recipes, eq(recipes.id, recipeShares.recipeId))
		.where(
			and(
				eq(recipeShares.userId, userId),
				eq(recipes.userId, userId),
				eq(recipeShares.visibility, 'public'),
			),
		)
		.limit(1)

	return row !== undefined
}

async function requireAccount(userId: string, database: SharingDatabase) {
	const [account] = await database
		.select({ id: user.id })
		.from(user)
		.where(eq(user.id, userId))

	if (!account) throw new Error('sign in to share recipes')
}

export async function saveSharingProfile(
	userId: string,
	input: z.infer<typeof sharingProfileInput>,
	database: Database = getDb(),
) {
	const data = sharingProfileInput.parse(input)
	await requireAccount(userId, database)

	return database.transaction(async (tx) => {
		const [profile] = await tx
			.insert(sharingProfiles)
			.values({ userId, ...data })
			.onConflictDoUpdate({
				target: sharingProfiles.userId,
				set: {
					handle: data.handle,
					displayName: data.displayName,
				},
			})
			.returning()

		return profile!
	})
}

async function shareableRecipe(
	userId: string,
	recipeId: string,
	database: SharingDatabase,
) {
	const [recipe] = await database
		.select()
		.from(recipes)
		.where(
			and(
				eq(recipes.id, recipeId),
				isNotNull(recipes.finalizedAt),
				or(eq(recipes.userId, userId), isNull(recipes.userId)),
			),
		)

	if (!recipe) throw new Error('finish a recipe you own before sharing it')

	return recipe
}

export async function getRecipeShare(
	userId: string,
	recipeId: string,
	database: SharingDatabase = getDb(),
) {
	const [share] = await database
		.select()
		.from(recipeShares)
		.where(
			and(eq(recipeShares.userId, userId), eq(recipeShares.recipeId, recipeId)),
		)

	return share ?? null
}

async function writeRecipeShare(
	userId: string,
	recipe: typeof recipes.$inferSelect,
	visibility: (typeof recipeShares.$inferSelect)['visibility'],
	database: SharingDatabase,
) {
	const existing = await getRecipeShare(userId, recipe.id, database)

	if (existing) {
		const [share] = await database
			.update(recipeShares)
			.set({
				visibility,
				token:
					existing.visibility === visibility
						? existing.token
						: crypto.randomUUID(),
			})
			.where(eq(recipeShares.id, existing.id))
			.returning()

		return share!
	}

	const base = sharingSlug(recipe.title)

	// Only title collisions need a suffix; the first title keeps the short address.
	for (let attempt = 0; attempt < 6; attempt++) {
		const slug = attempt ? `${base}-${crypto.randomUUID().slice(0, 8)}` : base

		const [share] = await database
			.insert(recipeShares)
			.values({
				id: crypto.randomUUID(),
				userId,
				recipeId: recipe.id,
				slug,
				visibility,
				token: crypto.randomUUID(),
				createdAt: new Date(),
			})
			.onConflictDoNothing()
			.returning()

		if (share) return share
		const concurrent = await getRecipeShare(userId, recipe.id, database)

		if (concurrent)
			return writeRecipeShare(userId, recipe, visibility, database)
	}

	throw new Error('could not create a sharing address — try again')
}

// Accounts receive a profile when they first need a recipe address. Use the
// readable name when available, adding a suffix only to resolve collisions.
export async function ensureSharingProfile(
	userId: string,
	database: SharingDatabase,
) {
	const existing = await getSharingProfile(userId, database)

	if (existing) return existing

	const [account] = await database
		.select({ name: user.name })
		.from(user)
		.where(eq(user.id, userId))

	if (!account) throw new Error('sign in to save recipes')
	const rawBase = sharingSlug(account.name).slice(0, 30) || 'cook'

	const base =
		rawBase.length >= 3 &&
		sharingProfileInput.shape.handle.safeParse(rawBase).success
			? rawBase
			: `cook-${rawBase}`

	for (let attempt = 0; attempt < 6; attempt++) {
		const handle =
			attempt === 0 ? base : `${base}-${crypto.randomUUID().slice(0, 8)}`

		const [profile] = await database
			.insert(sharingProfiles)
			.values({
				userId,
				handle,
				displayName: account.name.slice(0, 80) || 'cook',
			})
			.onConflictDoNothing()
			.returning()

		if (profile) return profile
		const concurrent = await getSharingProfile(userId, database)

		if (concurrent) return concurrent
	}

	throw new Error('could not create your profile — try again')
}

// The address exists even while the recipe is private; only its owner can read it.
export async function reservePrivateRecipeAddress(
	userId: string,
	recipe: typeof recipes.$inferSelect,
	database: SharingDatabase = getDb(),
) {
	const profile = await ensureSharingProfile(userId, database)
	const existing = await getRecipeShare(userId, recipe.id, database)

	const share =
		existing ?? (await writeRecipeShare(userId, recipe, 'private', database))

	return `/${profile.handle}/${share.slug}`
}

export async function getOwnedRecipeAtAddress(
	userId: string,
	handle: string,
	slug: string,
	database: SharingDatabase = getDb(),
) {
	const [row] = await database
		.select({ id: recipes.id })
		.from(recipeShares)
		.innerJoin(sharingProfiles, eq(sharingProfiles.userId, recipeShares.userId))
		.innerJoin(recipes, eq(recipes.id, recipeShares.recipeId))
		.where(
			and(
				eq(sharingProfiles.handle, handle),
				eq(recipeShares.slug, slug),
				eq(recipeShares.userId, userId),
				eq(recipes.userId, userId),
			),
		)

	return row ?? null
}

export async function setRecipeShare(
	userId: string,
	input: z.infer<typeof recipeShareInput>,
	database: Database = getDb(),
) {
	const data = recipeShareInput.parse(input)
	await requireAccount(userId, database)

	return database.transaction(async (tx) => {
		await ensureSharingProfile(userId, tx)

		return shareRecipe(userId, data, tx)
	})
}

// Where everyone reads a recipe, once it's public.
export async function shareWithPath(
	userId: string,
	share: typeof recipeShares.$inferSelect | null,
	database: SharingDatabase = getDb(),
) {
	if (!share) return null

	const profile =
		share.visibility === 'public'
			? await getSharingProfile(userId, database)
			: null

	return { ...share, path: profile && `/${profile.handle}/${share.slug}` }
}

async function shareRecipe(
	userId: string,
	data: z.infer<typeof recipeShareInput>,
	database: SharingDatabase,
) {
	const recipe = await shareableRecipe(userId, data.recipeId, database)

	// A recipe from a site is that site's: it has a page of its own to send, and
	// never goes out under the cook's name.
	if (recipe.userId === null && data.visibility === 'public')
		throw new Error('only recipes you made go in your gallery')

	return writeRecipeShare(userId, recipe, data.visibility, database)
}

// Many recipes put on the cook's page and taken off it at once: all or none.
export async function publishRecipesForUser(
	userId: string,
	input: z.infer<typeof publishingInput>,
	database: Database = getDb(),
) {
	const { publish, unpublish } = publishingInput.parse(input)

	await requireAccount(userId, database)

	return database.transaction(async (tx) => {
		const profile = await ensureSharingProfile(userId, tx)

		for (const recipeId of publish)
			await shareRecipe(userId, { recipeId, visibility: 'public' }, tx)

		for (const recipeId of unpublish)
			await shareRecipe(userId, { recipeId, visibility: 'private' }, tx)

		return profile
	})
}

const publicFields = {
	id: recipes.id,
	title: recipes.title,
	imageUrl: recipes.imageUrl,
	sourceUrl: recipes.sourceUrl,
	links: recipes.links,
	sourceNotes: recipes.sourceNotes,
	servings: recipes.servings,
	totalMinutes: recipes.totalMinutes,
	// What the page it came from says its readers thought of it.
	ratingValue: recipes.ratingValue,
	ratingCount: recipes.ratingCount,
	commentCount: recipes.commentCount,
}

async function publicContent(
	recipe: Pick<typeof recipes.$inferSelect, keyof typeof publicFields>,
	database: SharingDatabase,
) {
	const [ingredients, steps] = await Promise.all([
		database
			.select({ text: recipeIngredients.text })
			.from(recipeIngredients)
			.where(eq(recipeIngredients.recipeId, recipe.id))
			.orderBy(asc(recipeIngredients.position)),
		database
			.select({ text: recipeSteps.text })
			.from(recipeSteps)
			.where(eq(recipeSteps.recipeId, recipe.id))
			.orderBy(asc(recipeSteps.position)),
	])

	return {
		...recipe,
		ingredients: ingredients.map((line) => line.text),
		steps: steps.map((line) => line.text),
	}
}

export async function getPublicProfile(
	handle: string,
	database: SharingDatabase = getDb(),
) {
	const [profile] = await database
		.select({
			handle: sharingProfiles.handle,
			displayName: sharingProfiles.displayName,
			userId: sharingProfiles.userId,
		})
		.from(sharingProfiles)
		.where(eq(sharingProfiles.handle, handle))

	if (!profile) return null

	const published = await database
		.select({ ...publicFields, slug: recipeShares.slug })
		.from(recipeShares)
		.innerJoin(recipes, eq(recipes.id, recipeShares.recipeId))
		.where(
			and(
				eq(recipeShares.userId, profile.userId),
				eq(recipeShares.visibility, 'public'),
				isNotNull(recipes.finalizedAt),
				eq(recipes.userId, profile.userId),
			),
		)
		.orderBy(desc(recipeShares.createdAt))

	// A profile, and the name on it, is public only once it has a public recipe.
	if (published.length === 0) return null

	return {
		handle: profile.handle,
		displayName: profile.displayName,
		recipes: published,
	}
}

export async function getPublishedRecipe(
	address: { handle: string; slug: string } | { token: string },
	database: SharingDatabase = getDb(),
) {
	const [row] = await database
		.select({
			recipe: publicFields,
			forkedFromId: recipes.forkedFromId,
			handle: sharingProfiles.handle,
			displayName: sharingProfiles.displayName,
		})
		.from(recipeShares)
		.innerJoin(sharingProfiles, eq(sharingProfiles.userId, recipeShares.userId))
		.innerJoin(recipes, eq(recipes.id, recipeShares.recipeId))
		.where(
			and(
				'token' in address
					? and(
							eq(recipeShares.token, address.token),
							eq(recipeShares.visibility, 'public'),
							sql`false`,
						)
					: and(
							eq(sharingProfiles.handle, address.handle),
							eq(recipeShares.slug, address.slug),
							eq(recipeShares.visibility, 'public'),
						),
				isNotNull(recipes.finalizedAt),
				// One a site made isn't under the cook's name, even if it was once.
				eq(recipes.userId, sharingProfiles.userId),
			),
		)

	if (!row) return null

	const [original] = row.forkedFromId
		? await database
				.select({
					userId: sharingProfiles.userId,
					displayName: sharingProfiles.displayName,
				})
				.from(recipes)
				.innerJoin(sharingProfiles, eq(sharingProfiles.userId, recipes.userId))
				.where(eq(recipes.id, row.forkedFromId))
		: []

	// The original author is credited only while their profile is public, which
	// means any public recipe of theirs, not just the one this was copied from.
	const credited =
		original && (await hasPublicRecipe(original.userId, database))
			? original.displayName
			: null

	return {
		...(await publicContent(row.recipe, database)),
		publisher: { handle: row.handle, displayName: row.displayName },
		originalAuthorName: credited,
	}
}

export async function getWebRecipeLink(
	userId: string,
	recipeId: string,
	database: Database = getDb(),
) {
	const recipe = await shareableRecipe(userId, recipeId, database)

	if (recipe.userId !== null || !recipe.sourceUrl) return null

	const [existing] = await database
		.select()
		.from(webRecipeLinks)
		.where(eq(webRecipeLinks.recipeId, recipeId))

	if (existing) return existing
	const host = new URL(recipe.sourceUrl).hostname.replace(/^www\./, '')

	const site = host === 'seriouseats.com' ? 'serious-eats' : host

	for (let attempt = 0; attempt < 6; attempt++) {
		const slug = `${sharingSlug(recipe.title)}${attempt ? `-${crypto.randomUUID().slice(0, 8)}` : ''}`

		const [link] = await database
			.insert(webRecipeLinks)
			.values({ recipeId, site, slug })
			.onConflictDoNothing()
			.returning()

		if (link) return link

		const [concurrent] = await database
			.select()
			.from(webRecipeLinks)
			.where(eq(webRecipeLinks.recipeId, recipeId))

		if (concurrent) return concurrent
	}

	throw new Error('could not create a sharing address — try again')
}

export async function getWebRecipe(
	site: string,
	slug: string,
	database: SharingDatabase = getDb(),
) {
	const [recipe] = await database
		.select(publicFields)
		.from(webRecipeLinks)
		.innerJoin(recipes, eq(recipes.id, webRecipeLinks.recipeId))
		.where(
			and(
				eq(webRecipeLinks.site, site),
				eq(webRecipeLinks.slug, slug),
				isNull(recipes.userId),
				isNotNull(recipes.finalizedAt),
			),
		)

	return recipe ? publicContent(recipe, database) : null
}
