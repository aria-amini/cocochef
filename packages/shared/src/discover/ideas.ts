import type { FoundRecipe } from '@/lib/discover/server'

import {
	coursesOf,
	type MealTags,
	type PartCount,
	proteinGroupOf,
} from '../assistant/meal-parts'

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

// Its time.
function dinnerFacts(recipe: FoundRecipe) {
	return [
		recipe.totalMinutes
			? recipe.totalMinutes < 120
				? `${recipe.totalMinutes} min`
				: `${Math.round(recipe.totalMinutes / 60)} hours`
			: null,
	].filter((fact) => fact !== null)
}

// A dinner as a picture to pick by, and the line under its name.
export type Dish = {
	recipeId: string
	title: string
	imageUrl: string | null
	detail: string
	url: string | null | undefined
	siteName: string | undefined
}

export const asDish = (dinner: Dinner): Dish => ({
	...dinner,
	url: dinner.url,
	detail: dinnerFacts(dinner).join(' · '),
})

export type Craving = { part: PartCount; photo: string }

// American food is most of what there is, so it is no answer to what sounds
// good. Indian takes its place at the front.
const cravingRank = ({ name, count }: PartCount) =>
	name === 'indian' ? Infinity : count

// The countries with the most dishes, each with the photo of one of them.
export function cravings(
	cuisines: readonly PartCount[],
	recipes: readonly FoundRecipe[],
	limit = 8,
): Craving[] {
	const taken = new Set<string>()

	return cuisines
		.filter((part) => part.flag && part.count > 0 && part.name !== 'american')
		.sort((a, b) => cravingRank(b) - cravingRank(a))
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

// The countries to show, as many as there's room for. One from the whole list
// leads, so what's picked is always in sight.
export function countriesShown({
	cravings,
	cuisines,
	picked,
	pickedPhoto,
	room,
}: {
	cravings: readonly Craving[]
	cuisines: readonly PartCount[]
	// A country, or an area of them.
	picked: string | undefined
	// One of its dishes.
	pickedPhoto: string | null | undefined
	room: number
}): {
	part: Pick<PartCount, 'name' | 'flag'>
	photo: string | null | undefined
}[] {
	const shown = cravings.slice(0, room)

	if (!picked || shown.some(({ part }) => part.name === picked)) return shown

	return [
		{
			part: cuisines.find(({ name }) => name === picked) ?? { name: picked },
			photo: pickedPhoto,
		},
		...shown.slice(0, room - 1),
	]
}
