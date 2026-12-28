import { pantrySprites } from './sprites'

const ingredients = [
	...new Set(pantrySprites.flatMap((entry) => entry.aliases)),
]

// Foods whose name starts as typed, to finish it.
export function suggestFoods(query: string): string[] {
	const normalized = query.trim().toLowerCase()

	if (!normalized) return []

	return ingredients
		.filter((ingredient) => ingredient.startsWith(normalized))
		.slice(0, 6)
}
