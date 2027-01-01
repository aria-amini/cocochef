import { useDinner } from '../cooking/use-dinner'
import { useTicks } from '../cooking/use-ticks'
import { ingredientViewRows } from './ingredient-groups'
import type { IngredientCategories } from './model'
import { useFoodMarks } from './use-readiness'
import type { RecipeShop } from './use-recipe-shop'

// A recipe's ingredients as its page lists them, each with what its tick says and
// what else can be done with it. They have two sets of ticks: what's home, and,
// once it's cooking, a fresh one for what's gone in. Stopping brings back the
// first.
export function useRecipeRows(
	recipe: {
		id: string
		ingredients: string[]
		ingredientCategories?: IngredientCategories | undefined
	},
	shop: RecipeShop,
	// Whether what's home is said at all.
	tracked = true,
) {
	const kitchen = useFoodMarks(recipe.id, shop)
	const signedIn = tracked && shop.signedIn
	const ticks = useTicks(recipe.id, signedIn)
	const dinner = useDinner(recipe.id, signedIn)
	const cooking = signedIn && ticks.cooking
	const own = tracked && !cooking

	// While it's being shopped for, what's to buy leads, then what's home and what's
	// left out. Otherwise they're as the recipe has them.
	const shopping = own && dinner.planned && shop.rows.some((row) => row.onList)

	const rows = ingredientViewRows(
		recipe.ingredients,
		false,
		recipe.ingredientCategories,
	)

	const groupOf = (text: string) => {
		const food = kitchen.find(text)
		const standing = food && kitchen.standing(food)

		if (standing === 'listed' || standing === 'need') return 'buy'

		return standing === 'skipped' ? 'skip' : 'have'
	}

	const group = (key: string, text: string, has: (line: string) => boolean) => {
		const inIt = rows.filter(
			(row) => row.kind === 'ingredient' && has(row.text),
		)

		return inIt.length ? [{ kind: 'heading' as const, key, text }, ...inIt] : []
	}

	const isLeftOut = (text: string) => {
		const food = kitchen.find(text)

		return !!food && kitchen.isSkipped(food)
	}

	// Cooking, they keep the recipe's order, but for what's left out.
	const shown = shopping
		? [
				...group('buy', 'to buy', (text) => groupOf(text) === 'buy'),
				...group('have', 'already have', (text) => groupOf(text) === 'have'),
				...group('skip', 'not using', (text) => groupOf(text) === 'skip'),
			]
		: cooking
			? [
					...rows.filter(
						(row) => row.kind !== 'ingredient' || !isLeftOut(row.text),
					),
					...group('skip', 'not using', isLeftOut),
				]
			: rows

	return {
		kitchen,
		ticks,
		own,
		cooking,
		shopping,
		rows: shown.map((row) => {
			if (row.kind !== 'ingredient')
				return { kind: 'heading' as const, key: row.key, text: row.text }

			const food = tracked ? kitchen.find(row.text) : undefined
			const standing = food && kitchen.standing(food)

			const leftOut =
				!!food &&
				(cooking ? kitchen.isSkipped(food) : shopping && standing === 'skipped')

			const used = cooking && ticks.checked.has(`i${row.index}`)

			return {
				kind: 'ingredient' as const,
				key: row.key,
				text: row.text,
				food,
				leftOut,
				// Water and the like aren't shopped for, so there's nothing to say.
				plain: own ? shop.known && !food : !cooking || leftOut,
				// Home, or, once it's cooking, gone in.
				ticked: own ? standing === 'have' || standing === 'staple' : used,
				// Gone in, or left out: it steps back.
				faded: used || leftOut,
				// Whether it can be left out from here: not bought, or not used.
				canLeave:
					!!food &&
					!leftOut &&
					(cooking ? !used : shopping && standing === 'listed'),
				use: () => ticks.toggle(`i${row.index}`),
			}
		}),
	}
}
