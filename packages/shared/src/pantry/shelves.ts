import {
	catalogSections,
	filterCatalogItems,
	normalizeIngredientName,
} from './catalog'
import {
	keepsAWhile,
	kindOf,
	kindOrder,
	pantryPlaces,
	pantryShelves,
	shelfOfItem,
	type PantryShelf,
} from './kinds'
import type { PantryCategory, PantryLevel } from './model'

// A food the catalog knows that isn't kept: shown dashed, to add.
type Suggestion = { name: string; category: PantryCategory }

type Kept = Suggestion & { level: PantryLevel; frozenAt: Date | null }

// How many dashed foods a shelf shows before "more": fewer once the cook
// keeps some there, more on a bare shelf, where they're how to start.
const peekKept = 6

const peekBare = 12

// What most fridges hold, offered without a search.
export const fridgeUsuals = [
	'eggs',
	'milk',
	'butter',
	'yogurt',
	'cheddar',
	'chicken breast',
	'onions',
	'garlic',
	'lemons',
	'carrots',
]

const catalog: readonly Suggestion[] = [
	...new Map(
		catalogSections.flatMap((section) =>
			section.items.map(
				(name) => [name, { name, category: section.id }] as const,
			),
		),
	).values(),
]

// A shelf's share of some food, kind by kind: kept food by name, offered
// food in the catalog's own order, commonest first.
function onShelf<Food extends Suggestion & { frozenAt?: Date | null }>(
	foods: readonly Food[],
	shelf: PantryShelf,
	byName = true,
) {
	const rank = (food: Food) =>
		kindOrder.get(kindOf(food.name, food.category)) ?? 0

	return foods
		.filter((food) => shelfOfItem(food).id === shelf.id)
		.sort(
			(a, b) =>
				rank(a) - rank(b) || (byName ? a.name.localeCompare(b.name) : 0),
		)
}

function matching<Food extends { name: string }>(foods: Food[], query: string) {
	if (!query) return foods

	const names = new Set(
		filterCatalogItems(
			foods.map((food) => food.name),
			query,
		),
	)

	return foods.filter((food) => names.has(food.name))
}

// What keeps a while, shelf by shelf, to see all of it at once. A shelf with
// none is left out.
export const staplesByShelf = <Item extends Kept & { daysLeft: number }>(
	kept: Item[],
) =>
	pantryShelves
		.map((shelf) => ({
			id: shelf.id,
			label: shelf.label,
			items: onShelf(kept.filter(keepsAWhile), shelf),
		}))
		.filter((shelf) => shelf.items.length)

// The kitchen's shelves, by where they are: what's kept on each, what's on
// its way there, and what the catalog offers to add. Editing offers nothing,
// and a search shows only what it matches, all of it.
export function shelvesToShow<Item extends Kept>({
	kept,
	adding,
	query,
	editing,
	full,
}: {
	kept: Item[]
	adding: readonly Suggestion[]
	query: string
	editing: boolean
	// Shelves asked for all the catalog offers, by their ids.
	full: ReadonlySet<string>
}) {
	const keptNames = new Set([
		...kept.map((item) => normalizeIngredientName(item.name)),
		...adding.map((food) => food.name),
	])

	const suggestions = catalog.filter((food) => !keptNames.has(food.name))
	const typed = normalizeIngredientName(query)

	const places = pantryPlaces
		.map((place) => ({
			place,
			shelves: pantryShelves
				.filter((shelf) => shelf.place === place)
				.map((shelf) => {
					const items = matching(onShelf(kept, shelf), query)
					const pending = matching(onShelf(adding, shelf), query)

					// Fresh food comes from the grocery list, and there's too much
					// of it to browse: the fridge offers only what most fridges
					// hold, and the rest to a search.
					const offered = editing
						? []
						: shelf.id === 'fridge' && !query
							? fridgeUsuals.flatMap(
									(name) =>
										suggestions.find((food) => food.name === name) ?? [],
								)
							: matching(onShelf(suggestions, shelf, false), query)

					const whole = query !== '' || full.has(shelf.id)
					const peek = items.length ? peekKept : peekBare
					const out = items.filter((item) => item.level === 'out').length
					const short = items.filter((item) => item.level !== 'plenty').length

					return {
						id: shelf.id,
						label: shelf.label,
						items,
						pending,
						offered: whole ? offered : offered.slice(0, peek),
						more: !whole && offered.length > peek,
						// Nothing kept there yet.
						bare: !items.length && !pending.length,
						// What's short on it, when something is.
						short: out
							? { out: true, label: `${out} out` }
							: short
								? { out: false, label: `${short} low` }
								: undefined,
					}
				})
				// A bare shelf still shows if it has food to offer, as a place to
				// add to.
				.filter((shelf) => !shelf.bare || shelf.offered.length),
		}))
		.filter(({ shelves }) => shelves.length)

	return {
		places,
		// What was typed, when it's no food the kitchen or the catalog has.
		toAdd:
			typed.length > 0 &&
			typed.length <= 80 &&
			!keptNames.has(typed) &&
			!suggestions.some((food) => food.name === typed)
				? typed
				: undefined,
	}
}
