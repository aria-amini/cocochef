import { recipeIdInput } from '@cocochef/shared/recipes/input'
import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { z } from 'zod'

import { getDb } from '@/db/connection'
import { getMemberId, readSession } from '@/lib/auth/session'
import { readRecipe } from '@/lib/recipes/server'
import { resolveStoredImage } from '@/lib/s3'

import { recipeAt } from './recipe-at'
import {
	ensureSharingProfile,
	getOwnedRecipeAtAddress,
	getPublishedRecipe,
	getPublicProfile,
	hasPublicRecipe,
	publishRecipesForUser,
	getRecipeShare,
	getSharingProfile,
	getWebRecipe,
	getWebRecipeLink,
	saveSharingProfile,
	setRecipeShare,
	shareWithPath,
} from './repository'
import {
	publicRecipeInput,
	publishingInput,
	recipeShareInput,
	sharingProfileInput,
	unlistedRecipeInput,
	webRecipeInput,
} from './schema'

async function accountId() {
	const memberId = await getMemberId()

	if (!memberId) throw new Error('sign in to share recipes')

	return memberId
}

// Visibility is checked on every read, including after unpublishing.
function preventCaching() {
	setResponseHeader('Cache-Control', 'private, no-store')
	setResponseHeader('Referrer-Policy', 'no-referrer')
}

async function withPublicImage<T extends { imageUrl: string | null }>(
	recipe: T,
) {
	if (!recipe.imageUrl) return recipe

	try {
		return { ...recipe, imageUrl: await resolveStoredImage(recipe.imageUrl) }
	} catch {
		return { ...recipe, imageUrl: null }
	}
}

export const getMySharingProfile = createServerFn({ method: 'GET' }).handler(
	async () => {
		const session = await readSession()

		if (!session) return null

		const profile = await getSharingProfile(session.user.id)

		return profile
			? { ...profile, isPublic: await hasPublicRecipe(session.user.id) }
			: null
	},
)

// The cook's page, made from their name if they have none: nobody can open it
// until a recipe is on it.
export const openSharingProfile = createServerFn({ method: 'POST' }).handler(
	async () => ensureSharingProfile(await accountId(), getDb()),
)

export const publishRecipes = createServerFn({ method: 'POST' })
	.validator(publishingInput)
	.handler(async ({ data }) => publishRecipesForUser(await accountId(), data))

export const updateSharingProfile = createServerFn({ method: 'POST' })
	.validator(sharingProfileInput)
	.handler(async ({ data }) => {
		try {
			return await saveSharingProfile(await accountId(), data)
		} catch (error) {
			if (
				z
					.object({ cause: z.object({ code: z.literal('23505') }) })
					.safeParse(error).success
			)
				throw new Error('that handle is taken — choose another')
			throw error
		}
	})

export const getMyRecipeShare = createServerFn({ method: 'GET' })
	.validator(recipeIdInput)
	.handler(async ({ data }) => {
		const session = await readSession()

		return session
			? shareWithPath(
					session.user.id,
					await getRecipeShare(session.user.id, data.id),
				)
			: null
	})

export const updateRecipeShare = createServerFn({ method: 'POST' })
	.validator(recipeShareInput)
	.handler(async ({ data }) => {
		const userId = await accountId()

		return shareWithPath(userId, await setRecipeShare(userId, data))
	})

export const createWebSharingLink = createServerFn({ method: 'POST' })
	.validator(recipeIdInput)
	.handler(async ({ data }) => {
		const session = await readSession()

		if (!session) throw new Error('open the recipe on your shelf to share it')

		return getWebRecipeLink(session.user.id, data.id)
	})

export const readPublicProfile = createServerFn({ method: 'GET' })
	.validator(z.object({ handle: publicRecipeInput.shape.handle }))
	.handler(async ({ data }) => {
		preventCaching()

		const [session, profile] = await Promise.all([
			readSession(),
			getPublicProfile(data.handle),
		])

		if (!profile) return null

		// Whether the one reading it is the one it belongs to, so they can be
		// pointed to where it is changed.
		const yours = session
			? (await getSharingProfile(session.user.id))?.handle === profile.handle
			: false

		return {
			...profile,
			yours,
			recipes: await Promise.all(profile.recipes.map(withPublicImage)),
		}
	})

// A readable address in one round trip: the session, the published recipe,
// and the full one for someone signed in are all read here, not one request
// after another from the browser.
export const readRecipeAt = createServerFn({ method: 'GET' })
	.validator(publicRecipeInput)
	.handler(async ({ data }) => {
		preventCaching()

		const [session, published] = await Promise.all([
			readSession(),
			getPublishedRecipe(data),
		])

		return recipeAt({
			published: published ? await withPublicImage(published) : null,
			signedIn: Boolean(session),
			ownedId: async () =>
				session
					? ((
							await getOwnedRecipeAtAddress(
								session.user.id,
								data.handle,
								data.slug,
							)
						)?.id ?? null)
					: null,
			full: async (id) => (await readRecipe(id)) ?? null,
		})
	})

// Legacy unlisted links no longer grant access.
export const readUnlistedRecipe = createServerFn({ method: 'GET' })
	.validator(unlistedRecipeInput)
	.handler(() => {
		preventCaching()

		return null
	})

export const readWebRecipe = createServerFn({ method: 'GET' })
	.validator(webRecipeInput)
	.handler(async ({ data }) => {
		preventCaching()
		const recipe = await getWebRecipe(data.site, data.slug)

		return recipe ? withPublicImage(recipe) : null
	})
