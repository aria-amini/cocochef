import { foodOf } from '../pantry/foods'
import {
	ingredientSubject,
	splitIngredientAmount,
} from '../recipes/ingredient-line'
import type { GroceryItem } from './use-grocery-list'

// Which dish a food is for matters only with more than one.
export const forSeveral = (items: readonly GroceryItem[]) =>
	new Set(items.flatMap((item) => item.recipes.map((recipe) => recipe.id)))
		.size > 1

// A food to buy, as it's said on the list: its plain name, how much, and what
// tells it from the others on the shelf.
export function lineWords(
	item: Pick<GroceryItem, 'text' | 'brand' | 'recipes'>,
	sayFor: boolean,
) {
	const { amount, name: whole } = splitIngredientAmount(item.text)
	const name = foodOf(item.text)?.name ?? ingredientSubject(item.text)

	return {
		name,
		amount,
		detail: [
			item.brand,
			whole.toLowerCase() === name.toLowerCase() ? null : whole,
			sayFor && item.recipes.length
				? item.recipes.length > 1
					? `for ${item.recipes.length} dishes`
					: `for ${item.recipes[0]?.title.toLowerCase()}`
				: null,
		]
			.filter(Boolean)
			.join(' · '),
	}
}

// What the list is called: how much is left of it.
export const listTitle = (left: number, inCart: number) =>
	left ? `${left} to buy` : inCart ? 'all in the cart' : 'nothing to buy'

// What clearing it all does, asked before it's done.
export const clearAllWords = (items: number, inCart: number) =>
	`${items === 1 ? 'the one item on it comes off' : `all ${items} items come off`}${inCart ? ', and what you ticked won’t go in your pantry' : ''}.`
