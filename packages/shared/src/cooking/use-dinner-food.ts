import { atLeast, buyingForAll, enoughFor } from '../groceries/amounts'
import type { GroceryItem } from '../groceries/use-grocery-list'
import { foodOf } from '../pantry/foods'
import { foodKey } from '../pantry/readiness'
import { toLines, usePantry } from '../pantry/use-pantry'
import { amountOf } from '../recipes/ingredient-line'
import { shopFor, together, wantedBy } from '../recipes/use-recipe-shop'
import type { Planned } from './use-in-progress-row'

// A food a dinner in progress still needs that isn't on the list yet.
export type Missing = {
	key: string
	name: string
	// What adding it puts on the list.
	text: string
	recipes: { id: string; title: string }[]
	// The line it's on already, for another dinner, that needs more on it.
	onto?: string
	// What's on that line is enough already, so it's only marked as shared.
	covered?: boolean
}

// The food the dinners in progress still need, to offer for the list, each once
// however many ask for it.
export function useDinnerFood(
	plans: readonly Planned[],
	// What was just cleared is home before the pantry says so.
	list: { items: GroceryItem[]; leaving: GroceryItem[] },
) {
	return dinnerFood(
		plans,
		toLines([...list.items, ...list.leaving]),
		usePantry(true).data,
	)
}

export function dinnerFood(
	plans: readonly Pick<
		Planned,
		'recipeId' | 'title' | 'ingredients' | 'skipped'
	>[],
	lines: Parameters<typeof shopFor>[3],
	pantry: Parameters<typeof shopFor>[2] | undefined,
) {
	const missing = new Map<string, Missing>()

	// The recipes' lines for each food, as far as what's offered goes.
	const asked = new Map<string, string[]>()

	for (const plan of plans) {
		const shop = shopFor(plan.recipeId, plan.ingredients, pantry ?? [], lines)

		const lacking = pantry
			? shop.missing.filter((row) => !plan.skipped.includes(row.line))
			: []

		for (const row of lacking) {
			const key = foodKey(row.line)
			const recipe = { id: plan.recipeId, title: plan.title }
			const name = foodOf(row.line)?.name ?? row.name
			const same = missing.get(key)

			const share = (offer: Missing) => {
				if (!offer.recipes.some(({ id }) => id === recipe.id))
					offer.recipes.push(recipe)
			}

			// On the list for another dinner, it's offered only when that isn't
			// enough for them all, and shared by them either way.
			if (row.elsewhere) {
				const { id, text, recipes } = row.elsewhere
				const wanted = asked.get(key) ?? wantedBy(row.line, recipes, plans)

				const byHand = !recipes.length

				const next = byHand
					? atLeast(text, [...(wanted ?? []), ...row.asks])
					: ((wanted && enoughFor(same?.text ?? text, wanted, row.asks)) ??
						// With no telling, what it needs goes on top.
						together(same?.text ?? text, row.adds))

				if (!next) continue

				if (wanted) asked.set(key, [...wanted, ...row.asks])

				// Typed by hand and enough, it isn't tied to a dinner unasked.
				if (byHand && !same && next === text) continue

				if (same) {
					same.text = next
					same.covered = next === text
					share(same)
				} else
					missing.set(key, {
						key,
						name,
						text: next,
						recipes: [recipe],
						onto: id,
						covered: next === text,
					})

				continue
			}

			if (!same) {
				asked.set(key, row.asks)
				missing.set(key, {
					key,
					name,
					text: row.adds.slice(0, 200),
					recipes: [recipe],
				})

				continue
			}

			// One line, with enough on it for all of them.
			const all = [...(asked.get(key) ?? []), ...row.asks]
			const amount = buyingForAll(all)

			asked.set(key, all)
			same.text = (
				amount
					? `${amount} ${amountOf(same.text)?.rest ?? name}`
					: together(same.text, row.adds)
			).slice(0, 200)

			share(same)
		}
	}

	return [...missing.values()]
}
