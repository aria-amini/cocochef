import { toRestock } from '@cocochef/shared/groceries/restock'
import { checkableStepIndexes } from '@cocochef/shared/recipes/step-groups'
import { createServerFn } from '@tanstack/react-start'

import { getAccountId } from '@/lib/auth/session'
import {
	inProgressWithPhotos,
	myDishesWithPhotos,
} from '@/lib/cooking/in-progress'
import { listActiveCookingForUser } from '@/lib/cooking/repository'
import { siteNameFor } from '@/lib/discover/sites'
import { listGroceriesForUser } from '@/lib/groceries/repository'
import { listAgentsForUser } from '@/lib/mcp/consent.server'
import { pantryWithShelf } from '@/lib/pantry/server'
import { getRecipeForUser } from '@/lib/recipes/repository'
import { resolveStoredImage } from '@/lib/s3'

// What the cook is in the middle of, for home to lead with: a recipe being
// cooked, the step it is on and the one after; and a shop under way, with
// how much of the list is in the cart.
export const homeNow = createServerFn({ method: 'GET' }).handler(async () => {
	const accountId = await getAccountId()

	if (!accountId)
		return {
			signedIn: false,
			cooking: null,
			shopping: null,
			waiting: 0,
			inProgress: 0,
			loose: 0,
			plans: [],
			mine: [],
			groceries: [],
			foods: [],
			restock: [],
			hasAgent: false,
		}

	const [sessions, groceries, planned, pantry, mine, agents] =
		await Promise.all([
			listActiveCookingForUser(accountId),
			listGroceriesForUser(accountId),
			inProgressWithPhotos(accountId),
			pantryWithShelf(accountId),
			myDishesWithPhotos(accountId, 6),
			listAgentsForUser(accountId),
		])

	const latest = [...sessions].sort(
		(a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
	)[0]

	const recipe = latest
		? await getRecipeForUser(accountId, latest.recipeId)
		: null

	const steps = recipe ? checkableStepIndexes(recipe.steps) : []
	const done = new Set(latest?.checked ?? [])
	const at = steps.findIndex((index) => !done.has(`s${index}`))

	const cooking =
		latest && recipe
			? {
					recipeId: latest.recipeId,
					title: latest.title,
					sourceUrl: recipe.sourceUrl,
					siteName: siteNameFor(recipe.sourceUrl),
					imageUrl: recipe.imageUrl
						? await resolveStoredImage(recipe.imageUrl).catch(() => null)
						: null,
					minutesIn: Math.round(
						(Date.now() - latest.startedAt.getTime()) / 60_000,
					),
					steps: steps.length,
					// The step the cook is on, counted from one, and its words.
					on: at < 0 ? steps.length : at + 1,
					step: at < 0 ? null : (recipe.steps[steps[at] ?? 0] ?? null),
					next: at < 0 ? null : (recipe.steps[steps[at + 1] ?? -1] ?? null),
				}
			: null

	const inCart = groceries.filter((item) => item.checkedAt)
	const left = groceries.filter((item) => !item.checkedAt)

	// A shop is under way while anything is on the list: home says to finish
	// it until the list is cleared.
	const shopping = groceries.length
		? {
				inCart: inCart.length,
				total: groceries.length,
			}
		: null

	return {
		signedIn: true,
		cooking,
		shopping,
		waiting: left.length,
		inProgress: planned.length,
		// Lines no recipe in progress asks for, which only the list's own bar
		// points to.
		loose: left.filter(
			(item) =>
				!item.recipes.some((recipe) =>
					planned.some((plan) => plan.recipeId === recipe.id),
				),
		).length,
		// Both in full, so home leads with them from the first draw.
		plans: planned,
		mine,
		groceries,
		// What to offer the list when there's little on it.
		restock: toRestock(pantry),
		// An agent such as Claude can already look around.
		hasAgent: agents.length > 0,
		// What the kitchen has to cook with.
		foods: pantry
			.filter((item) => !item.expired && item.level !== 'out')
			.map(({ name, brand, spriteKey, category, spoils, daysLeft }) => ({
				name,
				brand,
				spriteKey,
				category,
				spoils,
				daysLeft,
			})),
	}
})
