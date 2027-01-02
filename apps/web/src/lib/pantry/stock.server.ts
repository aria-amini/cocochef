import { groceryLine } from '@cocochef/shared/groceries/list'
import { findForRecipe, shelfState } from '@cocochef/shared/pantry/foods'
import { type Readiness, readinessOf } from '@cocochef/shared/pantry/readiness'
import { lineStatus } from '@cocochef/shared/pantry/status'
import {
	ingredientHeading,
	ingredientSubject,
} from '@cocochef/shared/recipes/ingredient-line'

import { getAccountId } from '@/lib/auth/session'
import { plansForUser } from '@/lib/cooking/plans'
import { listGroceriesForUser } from '@/lib/groceries/repository'
import { ingredientLinesFor } from '@/lib/recipes/repository'

import { listPantryForUser } from './repository'

// Food that spoils within this many days is worth using first.
const soonDays = 3

// The pantry's foods a recipe can count on: not past their time, and marked
// stale once unseen for a while.
function keptNow(pantry: Awaited<ReturnType<typeof listPantryForUser>>) {
	const now = new Date()

	return pantry.flatMap((item) => {
		const shelf = shelfState(item, now)

		return shelf.state === 'expired'
			? []
			: [{ ...item, ...shelf, stale: shelf.state === 'stale' }]
	})
}

// How ready each recipe is to cook, for the shelf to show at a glance.
// Nothing for a visitor, or a kitchen with nothing in it yet.
export async function recipeReadiness(recipeIds: string[]) {
	const ready = new Map<string, Readiness>()
	const accountId = await getAccountId()

	if (!accountId || !recipeIds.length) return ready

	const [pantry, list, lines, plans] = await Promise.all([
		listPantryForUser(accountId),
		listGroceriesForUser(accountId),
		ingredientLinesFor(recipeIds),
		plansForUser(accountId),
	])

	if (!pantry.length) return ready

	const kept = keptNow(pantry)
	const skips = new Map(plans.map((plan) => [plan.recipeId, plan.skipped]))

	for (const [id, recipeLines] of lines) {
		const forIt = list.filter((item) =>
			item.recipes.some((recipe) => recipe.id === id),
		)

		// In the cart, it's as good as home: there's nothing left to buy.
		const bought = forIt.flatMap((item) =>
			item.checkedAt
				? [
						{
							name: ingredientSubject(groceryLine(item.text)),
							level: 'plenty' as const,
							stale: false,
							confirmedAt: item.checkedAt,
						},
					]
				: [],
		)

		const readiness = readinessOf(
			recipeLines,
			[...bought, ...kept],
			forIt.filter((item) => !item.checkedAt),
			skips.get(id),
		)

		if (readiness) ready.set(id, readiness)
	}

	return ready
}

// How much of each recipe the signed-in cook's kitchen has, for a list to
// say at a glance: how many of its foods are home, of how many, and what of
// the kitchen's it would use before it goes. Nothing for a visitor, or a
// kitchen with nothing in it yet.
export async function kitchenStock(recipeIds: string[]) {
	const stock = new Map<
		string,
		{
			have: number
			total: number
			uses: string[]
			// Every food of the kitchen's it takes, by its name there.
			foods: string[]
			need: string[]
			// Each food line as written, and whether the kitchen has it.
			lines: { text: string; have: boolean }[]
		}
	>()

	const accountId = await getAccountId()

	if (!accountId || !recipeIds.length) return stock

	const pantry = await listPantryForUser(accountId)

	if (!pantry.length) return stock

	const kept = keptNow(pantry)
	const lines = await ingredientLinesFor(recipeIds)

	for (const [id, recipeLines] of lines) {
		const food = recipeLines.filter(
			(line) => line.trim() && ingredientHeading(line) === undefined,
		)

		const statuses = food.flatMap((line) => lineStatus(line, kept, []) ?? [])

		// What would go on the list, by its food's name.
		const need = food.flatMap((line) => {
			const status = lineStatus(line, kept, [])

			return status?.kind === 'need' || status?.kind === 'stale'
				? [ingredientSubject(line)]
				: []
		})

		const used = food.flatMap((line) => {
			const item = findForRecipe(line, kept)

			return item && item.level !== 'out' ? [item] : []
		})

		const uses = used.flatMap((item) =>
			item.spoils && item.daysLeft <= soonDays ? [item.name] : [],
		)

		stock.set(id, {
			have: statuses.filter(
				(status) => status.kind === 'have' || status.kind === 'low',
			).length,
			total: statuses.length,
			uses: [...new Set(uses)],
			foods: [...new Set(used.map((item) => item.name))],
			need: [...new Set(need)],
			lines: food.map((line) => {
				const status = lineStatus(line, kept, [])

				return {
					text: line,
					have: status?.kind === 'have' || status?.kind === 'low',
				}
			}),
		})
	}

	return stock
}
