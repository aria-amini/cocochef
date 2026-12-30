import type { FoundRecipe } from '@/lib/discover/server'

import {
	coursesOf,
	type MealTags,
	type PartCount,
	proteinGroupOf,
} from '../assistant/meal-parts'
import { toBuy } from './effort-choices'

export type Dinner = FoundRecipe & { recipeId: string; imageUrl: string }

// Goes beside dinner rather than being it. A sauce or rice is that only by
// itself: "chicken with peanut sauce" is dinner. So are cabbage rolls, where
// dinner rolls are bread.
const besideDinner =
	/\b(?:bread|focaccia|pita bread|biscuits?|(?:dinner|yeast|crescent|garlic|potato|cinnamon) rolls|scones?|pancakes?|waffles?|torta|deviled eggs)\b|^(?!.*\b(?:with|in)\b).*\b(?:hummus|dip|sauce|dressing|(?:basmati|jasmine|white|brown) rice)$/i

// What makes a dish dinner on its own: what it is made of, or its kind. A
// salad or a tray of vegetables with neither goes beside one.
const lightProteins = ['vegetarian', 'dairy', 'mushrooms', 'bacon']

const fillingForms = new Set([
	'noodles',
	'soup & stew',
	'pasta',
	'rice',
	'sandwich',
	'stir fry',
	'curry',
	'wrap',
	'tacos',
])

// A cut comes with its protein before it, bacon with pork, so a protein with a
// cut named is judged by the cut.
const isFilling = ({ proteins, forms }: MealTags) =>
	proteins.some(
		(protein) =>
			!lightProteins.includes(protein) &&
			!proteins.some((cut) => proteinGroupOf(cut) === protein),
	) || forms.some((form) => fillingForms.has(form))

// A dish worth putting in front of someone: a meal, with a photo to want it by.
const isDinner = (recipe: FoundRecipe): recipe is Dinner =>
	!!recipe.recipeId &&
	!!recipe.imageUrl &&
	!!recipe.tags &&
	isFilling(recipe.tags) &&
	coursesOf(recipe.title)[0] === 'entree' &&
	!besideDinner.test(recipe.title.trim())

// An order that looks shuffled and holds for the day, so the server and the
// browser agree on it and tomorrow opens on something else.
function shuffledFor(day: string, id: string) {
	let hash = 2_166_136_261

	for (const letter of day + id)
		hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 16_777_619)

	return hash >>> 0
}

// The dinners among these, best first, ten at a time, each ten in a new order
// daily.
export function dinners(
	recipes: readonly FoundRecipe[],
	day = new Date().toISOString().slice(0, 10),
): Dinner[] {
	const found = recipes.filter(isDinner)
	const ten = new Map(found.map((dish, at) => [dish, Math.floor(at / 10)]))

	return found.sort(
		(a, b) =>
			(ten.get(a) ?? 0) - (ten.get(b) ?? 0) ||
			shuffledFor(day, a.recipeId) - shuffledFor(day, b.recipeId),
	)
}

// Its time, and what is still to buy for a kitchen that has some of it.
export function dinnerFacts(recipe: FoundRecipe) {
	const buy = recipe.stock?.have ? toBuy(recipe) : undefined

	return [
		recipe.totalMinutes
			? recipe.totalMinutes < 120
				? `${recipe.totalMinutes} min`
				: `${Math.round(recipe.totalMinutes / 60)} hours`
			: null,
		buy === undefined ? null : buy ? `${buy} to buy` : 'all home',
	].filter((fact) => fact !== null)
}

export type Craving = { part: PartCount; photo: string }

// The countries with the most dishes, each with the photo of one of them.
export function cravings(
	cuisines: readonly PartCount[],
	recipes: readonly FoundRecipe[],
	limit = 8,
): Craving[] {
	const taken = new Set<string>()

	return cuisines
		.filter((part) => part.flag && part.count > 0)
		.sort((a, b) => b.count - a.count)
		.flatMap((part) => {
			const dish = recipes
				.filter(isDinner)
				.find(
					(recipe) =>
						!taken.has(recipe.recipeId) &&
						recipe.tags?.cuisines.includes(part.name),
				)

			if (!dish) return []
			taken.add(dish.recipeId)

			return [{ part, photo: dish.imageUrl }]
		})
		.slice(0, limit)
}
