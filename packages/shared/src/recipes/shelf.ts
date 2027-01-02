import type { listShelf } from '@/lib/recipes/server'

import { count } from '../utils/count'

export type ShelfRecipe = Awaited<
	ReturnType<typeof listShelf>
>['recipes'][number]

// The shelf's sections: what's being shopped for leads, newest first, and
// goes back to its own once it's cooked or dropped; recipes still being
// written are kept apart, so they're easy to come back to.
export function shelfSections(
	recipes: readonly ShelfRecipe[],
	inProgress: readonly string[],
	me: string | null | undefined,
) {
	const mine = (recipe: ShelfRecipe) => !!me && recipe.userId === me
	const shelved = recipes.filter((recipe) => !inProgress.includes(recipe.id))

	return {
		mine,
		drafts: recipes.filter((recipe) => mine(recipe) && !recipe.finalizedAt),
		inProgress: inProgress.flatMap((id) =>
			recipes.filter(
				(recipe) => recipe.id === id && (!mine(recipe) || recipe.finalizedAt),
			),
		),
		own: shelved.filter((recipe) => mine(recipe) && recipe.finalizedAt),
		saved: shelved.filter((recipe) => !mine(recipe)),
	}
}

// What a draft has so far, and what it is still missing.
export function progressOf(written: ShelfRecipe['written']) {
	if (!written || (!written.ingredients && !written.steps))
		return 'just a name so far'

	return [
		written.ingredients
			? count(written.ingredients, 'ingredient', 'ingredients')
			: 'no ingredients yet',
		written.steps ? count(written.steps, 'step', 'steps') : 'no steps yet',
	].join(' · ')
}

// Your recipes, however they came to be yours, and the ones you cooked.
export const shelfKinds = ['all', 'cooked'] as const

export type ShelfKind = (typeof shelfKinds)[number]

// What each says with nothing to show yet.
export const noneYet: Record<ShelfKind, string> = {
	all: 'write your own, or bring one in from a link. recipes you save show here too',
	cooked: 'recipes you finish cooking show here',
}
