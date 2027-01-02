import {
	countParts,
	fitsPicks,
	hasPicks,
	type MealPicks,
	type MealTags,
} from '@cocochef/shared/assistant/meal-parts'
import { cuisinesIn } from '@cocochef/shared/discover/areas'
import { quickMinutes } from '@cocochef/shared/discover/effort-choices'
import { type Dinner, dinners } from '@cocochef/shared/discover/ideas'
import { siteNameFor } from '@cocochef/shared/discover/sites'
import { foodToUseSoon } from '@cocochef/shared/pantry/use-soon'
import type { RecipeEffort } from '@cocochef/shared/recipes/effort'
import { recipeSorts } from '@cocochef/shared/recipes/loved'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { getDb } from '@/db/connection'
import { mealTagsByKey, withMealTags } from '@/lib/assistant/meal-tags.server'
import { getViewerId } from '@/lib/auth/session'
import { pantryWithShelf } from '@/lib/pantry/server'
import { kitchenStock } from '@/lib/pantry/stock.server'
import { effortFor } from '@/lib/recipes/effort.server'
import {
	findVisibleRecipeKeys,
	findVisibleRecipesById,
	lovedSharedRecipes,
	popularSharedRecipes,
	risingSharedRecipes,
	sharedRecipeKeys,
	type RecipeSearch,
} from '@/lib/recipes/repository'
import { resolveStoredImage } from '@/lib/s3'
import { kept } from '@/lib/utils/kept'

type SharedRecipe = Awaited<ReturnType<typeof popularSharedRecipes>>[number]

// A recipe to show: in cocochef (`recipeId`) or a page on a site (`url`).
export type FoundRecipe = {
	recipeId?: string | undefined
	url?: string | undefined
	title: string
	imageUrl?: string | undefined
	siteName: string
	saved: boolean
	draft: boolean
	// Search words only its ingredients held.
	ingredientMatches: string[]
	// How its readers rated it, once its page has been read.
	rating?: { value: number; count: number } | undefined
	// The parts of a meal it was tagged with; null when it isn't a meal.
	tags?: MealTags | null | undefined
	// How long it takes, when its page says.
	totalMinutes?: number | undefined
	// How much of it the cook's kitchen has, and what of it it would use up.
	stock?:
		| {
				have: number
				total: number
				uses: string[]
				// Every food of the kitchen's it takes, by its name there.
				foods: string[]
				need: string[]
				lines: { text: string; have: boolean }[]
		  }
		| undefined
	// What it asks of the cook: hands-on and waiting time, servings, keeping.
	effort?: RecipeEffort | undefined
}

const ratingOf = (recipe: {
	ratingValue: number | null
	ratingCount: number | null
}) =>
	recipe.ratingValue !== null && recipe.ratingCount
		? { value: recipe.ratingValue, count: recipe.ratingCount }
		: undefined

const fromShared = (recipe: SharedRecipe): FoundRecipe => ({
	recipeId: recipe.id,
	url: recipe.sourceUrl ?? undefined,
	title: recipe.title,
	imageUrl: recipe.imageUrl ?? undefined,
	siteName: siteNameFor(recipe.sourceUrl) ?? 'cocochef',
	saved: false,
	draft: false,
	ingredientMatches: [],
	rating: ratingOf(recipe),
	totalMinutes: recipe.totalMinutes ?? undefined,
})

const names = z.array(z.string().max(60)).max(100).optional()

const mealPicks = z
	.object({ cuisine: names, flavor: names, protein: names, form: names })
	.default({})

// The first `limit` recipes a search matches once the meal picks narrow them,
// and the meals among all its matches, for the bubbles to count. The picks
// narrow every match, so a cuisine few recipes have is found however far down
// the list they sit.
async function narrowedSearch(
	userId: string,
	search: RecipeSearch,
	picks: MealPicks,
	limit: number,
) {
	const matches = await findVisibleRecipeKeys(userId, search)
	const tags = await mealTagsByKey(matches)

	const kept = hasPicks(picks)
		? matches.filter((_, index) => {
				const meal = tags[index]

				return meal !== undefined && fitsPicks(meal, picks)
			})
		: matches

	const found = await findVisibleRecipesById(
		userId,
		search,
		kept.slice(0, limit).map((match) => match.id),
	)

	return { found, meals: tags.flatMap((meal) => meal ?? []) }
}

// Every recipe this user could cook or start from, matched by name or
// ingredient: the user's own shelf (`saved`), then shared ones.
//
// Sorted by rating, it is every rated recipe instead, with or without words,
// most loved or most rated first. Picked meal parts (cuisine, protein, kind
// of dish) narrow every recipe in cocochef; with no words or sort, they pick
// from all of them, most loved first.
export const searchRecipes = createServerFn({ method: 'GET' })
	.validator(
		z.object({
			q: z.string().trim().max(80),
			sort: z.enum(recipeSorts).optional(),
			picks: mealPicks,
			minutes: z.number().int().positive().max(1440).optional(),
		}),
	)
	.handler(async ({ data }) => {
		const userId = await getViewerId()

		const asked =
			data.q !== '' ||
			data.sort !== undefined ||
			data.minutes !== undefined ||
			hasPicks(data.picks)

		const { found, meals } = asked
			? await narrowedSearch(
					userId,
					{ query: data.q, sort: data.sort, minutes: data.minutes },
					data.picks,
					data.sort !== undefined ? 120 : 80,
				)
			: { found: [], meals: [] }

		const counts = asked ? countParts(meals, data.picks) : undefined

		// Uploaded photos are stored as bucket keys; clients need a fetchable URL.
		const images = await Promise.all(
			found.map(({ imageUrl }) =>
				imageUrl
					? resolveStoredImage(imageUrl).catch(() => null)
					: Promise.resolve(null),
			),
		)

		return {
			counts,
			results: await withStock(
				await withMealTags(
					found.map((recipe, index): FoundRecipe => ({
						...fromShared(recipe),
						imageUrl: images[index] ?? undefined,
						// On your shelf, the site shows only while the source link is
						// still set; a recipe made your own names no site.
						siteName:
							siteNameFor(recipe.sourceUrl) ??
							(recipe.owned || recipe.saved ? '' : 'cocochef'),
						saved: recipe.saved,
						draft: recipe.owned && !recipe.finalizedAt,
						ingredientMatches: recipe.ingredientMatches,
					})),
				),
			),
		}
	})

const popularLimit = 120

// Home leads with Indian food, and none of the most loved may be Indian, so a
// few of its own come after them.
const leadCuisine = 'indian'

const leadLimit = 12

// The shared recipes that are meals, by their tags, and how many there are of
// each kind. Everyone sees the same ones, and counting them all takes longer
// than the rest of a page.
const sharedMeals = kept(5 * 60_000, async () => {
	const recipes = await sharedRecipeKeys()
	const tags = await mealTagsByKey(recipes)

	const meals = recipes.flatMap(({ id }, index) => {
		const meal = tags[index]

		return meal ? [{ id, ...meal }] : []
	})

	return { meals, counts: countParts(meals, {}) }
})

// The shared recipes tagged with any of these cuisines.
const sharedFrom = async (cuisines: readonly string[]) =>
	(await sharedMeals()).meals.flatMap((meal) =>
		meal.cuisines.some((name) => cuisines.includes(name)) ? [meal.id] : [],
	)

// The most loved shared recipes, for an empty search to browse.
export const popularRecipes = createServerFn({ method: 'GET' }).handler(
	async () => {
		const userId = await getViewerId()

		const [shared, { counts }, indian] = await Promise.all([
			popularSharedRecipes(userId, popularLimit),
			sharedMeals(),
			sharedFrom([leadCuisine]),
		])

		const known = new Set(shared.map((recipe) => recipe.id))

		const lead = await popularSharedRecipes(
			userId,
			leadLimit,
			getDb(),
			indian.filter((id) => !known.has(id)),
		)

		return {
			// The bubbles offer what every shared recipe is, not only these few.
			counts,
			results: await withStock(
				await withMealTags([...shared, ...lead].map(fromShared)),
			),
		}
	},
)

// Enough to choose from in a row, and too few for a row to be worth it.
const rowLimit = 10

const rowLeast = 3

// How many to draw a row from: some are sides, or hold the food's words
// without taking it.
const rowPool = 80

const dinnersOf = async (found: SharedRecipe[]) =>
	dinners(await withStock(await withMealTags(found.map(fromShared))))

// The dinners that take the food going off soonest, passing over food that
// few of them do.
async function usingSoon(userId: string) {
	const pantry = await pantryWithShelf(userId)

	const soon = foodToUseSoon(
		pantry.filter((item) => !item.expired && item.level !== 'out'),
	)

	for (const { name } of soon) {
		// oxlint-disable-next-line no-await-in-loop -- the first is nearly always enough
		const found = await dinnersOf(
			await lovedSharedRecipes(userId, { query: name }, rowPool),
		)

		const dishes = found.filter((dish) => dish.stock?.foods.includes(name))

		if (dishes.length >= rowLeast)
			return { food: name, dishes: dishes.slice(0, rowLimit) }
	}

	return undefined
}

// How many foods can be used up at once.
const usedUpAtMost = 6

// Past these, the best of them have been seen.
const usedUpShown = 60

// The dinners that use up the foods picked: those taking the most of them
// first, so there's something to cook when nothing takes them all.
export const dinnersUsing = createServerFn({ method: 'GET' })
	.validator(
		z.object({
			foods: z.array(z.string().trim().min(1).max(200)).max(usedUpAtMost),
		}),
	)
	.handler(async ({ data: { foods } }) => {
		if (!foods.length) return []

		const userId = await getViewerId()

		// Together first: few recipes take two foods, and one that does can be
		// far down the list of either.
		const searches = [...(foods.length > 1 ? [foods.join(' ')] : []), ...foods]

		const found = await Promise.all(
			searches.map((query) => lovedSharedRecipes(userId, { query }, rowPool)),
		)

		const all = new Map(found.flat().map((recipe) => [recipe.id, recipe]))

		const dishes = (await dinnersOf([...all.values()])).map((dish) => ({
			...dish,
			uses: foods.filter((food) => dish.stock?.foods.includes(food)),
		}))

		return dishes
			.filter((dish) => dish.uses.length)
			.sort((a, b) => b.uses.length - a.uses.length)
			.slice(0, usedUpShown)
	})

// What home offers a cook with no dinner picked, in rows each named for why:
// dinners that use up food, quick ones, and what others are making lately.
// Each holds other dishes than the rows before it.
export const dinnerRows = createServerFn({ method: 'GET' }).handler(
	async () => {
		const userId = await getViewerId()

		const [uses, quick, popular] = await Promise.all([
			usingSoon(userId),
			lovedSharedRecipes(
				userId,
				{ query: '', minutes: quickMinutes },
				rowPool,
			).then(dinnersOf),
			risingSharedRecipes(userId, rowPool).then(dinnersOf),
		])

		const shown = new Set(uses?.dishes.map((dish) => dish.recipeId))

		const others = (dishes: Dinner[]) => {
			const row = dishes
				.filter((dish) => !shown.has(dish.recipeId))
				.slice(0, rowLimit)

			for (const dish of row) shown.add(dish.recipeId)

			return row
		}

		return { uses, quick: others(quick), popular: others(popular) }
	},
)

// How many recipes are looked through for each lot of dinners past the first.
const lot = 40

// More dinners than home's row holds, as it is scrolled. A lot can hold fewer
// dinners than recipes, or some the row had; `next` is where the one after starts.
export const moreDinners = createServerFn({ method: 'GET' })
	.validator(
		z.object({
			why: z.enum(['popular', 'quick', 'country']),
			country: z.string().max(60).optional(),
			from: z.number().int().min(0).max(100_000),
		}),
	)
	.handler(async ({ data: { why, country = '', from } }) => {
		const userId = await getViewerId()

		const found =
			why === 'popular'
				? await risingSharedRecipes(userId, lot, getDb(), from)
				: why === 'country'
					? await popularSharedRecipes(
							userId,
							lot,
							getDb(),
							await sharedFrom(cuisinesIn(country)),
							from,
						)
					: await lovedSharedRecipes(
							userId,
							{ query: '', minutes: quickMinutes },
							lot,
							getDb(),
							from,
						)

		return {
			dishes: await dinnersOf(found),
			next: found.length === lot ? from + lot : null,
		}
	})

// Each recipe in cocochef with how much of it the kitchen has, and what it
// asks of the cook.
async function withStock<T extends FoundRecipe>(found: T[]) {
	const ids = found.flatMap((recipe) => recipe.recipeId ?? [])
	const [stock, effort] = await Promise.all([kitchenStock(ids), effortFor(ids)])

	return found.map((recipe) => {
		if (!recipe.recipeId) return recipe

		const held = stock.get(recipe.recipeId)
		const asks = effort.get(recipe.recipeId)

		return { ...recipe, stock: held ?? recipe.stock, effort: asks }
	})
}
