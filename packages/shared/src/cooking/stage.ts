import type { RecipeShop } from '../recipes/use-recipe-shop'

type Row = RecipeShop['rows'][number]

// Where a recipe is on its way to the table, said the same on every screen:
// food to buy, all of it here, or on the stove.
export type Stage = {
	at: 'buy' | 'ready' | 'cooking'
	label: string
	// The food still to get, listed already or not.
	toGet: readonly Row[]
}

export const stageOf = (
	rows: readonly Row[],
	skips: ReadonlySet<string>,
	cooking: boolean,
) =>
	stageFrom(
		rows.filter((row) =>
			// In the cart is as good as home.
			row.onList ? !row.onList.inCart : !row.home && !skips.has(row.line),
		),
		cooking,
	)

export function stageFrom(toGet: readonly Row[], cooking: boolean): Stage {
	if (cooking) return { at: 'cooking', label: 'cooking', toGet: [] }

	return toGet.length
		? { at: 'buy', label: `${toGet.length} to buy`, toGet }
		: { at: 'ready', label: 'ready to cook', toGet }
}
