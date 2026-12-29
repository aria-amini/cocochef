import { getDb, type Database } from '@/db/connection'

import {
	createRecipeForUser,
	getRecipeForUser,
	listShelfForUser,
} from './repository'
import {
	toTransferDocument,
	toTransferRecipe,
	type TransferRecipe,
} from './transfer'

// One recipe the user can see, or the whole shelf, in the transfer format.
// `origin` is this site's address, for the photos it stores.
export async function exportRecipesForUser(
	userId: string,
	origin: string,
	recipeId?: string,
	database: Database = getDb(),
) {
	const shelf = await listShelfForUser(userId, database)
	const ids = recipeId ? [recipeId] : shelf.recipes.map((recipe) => recipe.id)
	const exported: TransferRecipe[] = []

	for (const id of ids) {
		const recipe = await getRecipeForUser(userId, id, database)

		if (!recipe) continue

		exported.push(toTransferRecipe(recipe, origin))
	}

	return toTransferDocument(exported)
}

function sameLines(a: string[], b: string[]) {
	return a.length === b.length && a.every((line, index) => line === b[index])
}

function trimmed(lines: string[] | undefined) {
	return (lines ?? []).map((line) => line.trim()).filter(Boolean)
}

// Recipes come in as the user's own, finished, and private: a draft in the file
// is a recipe on the shelf, not another draft to open and finish. One already
// on their shelf, saved or their own, with the same name and the same
// ingredients and steps is skipped, so a file can be brought in twice, or after
// a partly failed try, without doubling anything.
export async function importRecipesForUser(
	userId: string,
	recipes: TransferRecipe[],
	database: Database = getDb(),
) {
	const shelf = await listShelfForUser(userId, database)

	const known: { title: string; ingredients: string[]; steps: string[] }[] = []

	for (const { id } of shelf.recipes) {
		const recipe = await getRecipeForUser(userId, id, database)

		if (recipe) known.push(recipe)
	}

	let imported = 0
	let skipped = 0

	for (const recipe of recipes) {
		const ingredients = trimmed(recipe.ingredients)
		const steps = trimmed(recipe.steps)

		if (
			known.some(
				(have) =>
					have.title === recipe.title &&
					sameLines(have.ingredients, ingredients) &&
					sameLines(have.steps, steps),
			)
		) {
			skipped += 1
			continue
		}

		const created = await createRecipeForUser(
			userId,
			{
				title: recipe.title,
				imageUrl: recipe.imageUrl,
				sourceUrl: recipe.sourceUrl,
				links: recipe.links,
				sourceNotes: recipe.sourceNotes,
				notes: recipe.notes || undefined,
				ingredients,
				ingredientCategories: recipe.ingredientCategories,
				steps,
			},
			database,
		)

		if (created) {
			imported += 1
			known.push({ title: recipe.title, ingredients, steps })
		}
	}

	return { imported, skipped }
}
