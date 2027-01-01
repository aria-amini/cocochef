import type { PantryCategory } from '../pantry/model'

export const recipeTitleMax = 120

export const recipeNotesMax = 2000

// zod measures string length in code points, so truncate the same way to avoid splitting a surrogate pair
export const clampRecipeTitle = (title: string) =>
	Array.from(title.trim()).slice(0, recipeTitleMax).join('')

// Uploaded photos live in storage under the owner's prefix; imports keep a URL.
export const recipePhotoKey = (userId: string) =>
	`recipes/${userId}-${crypto.randomUUID()}`

export const ownsRecipePhoto = (userId: string, image: string) =>
	image.startsWith(`recipes/${userId}-`)

export const recipeLinksMax = 10

// The cook's own grouping for ingredients, keyed by the ingredient's line.
// Lines without an entry are grouped by guessing from the food.
export type IngredientCategories = Partial<Record<string, PantryCategory>>

export function formatMinutes(minutes: number) {
	const hours = Math.floor(minutes / 60)
	const rest = minutes % 60

	if (!hours) return `${rest} min`

	return rest ? `${hours} hr ${rest} min` : `${hours} hr`
}

export function matchesRecipeQuery(title: string, query: string | undefined) {
	return !query || title.toLocaleLowerCase().includes(query.toLocaleLowerCase())
}
