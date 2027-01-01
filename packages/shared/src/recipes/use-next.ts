import { useDinner } from '../cooking/use-dinner'
import { useTicks } from '../cooking/use-ticks'
import { checkableStepIndexes } from './step-groups'
import { useReadiness } from './use-readiness'
import type { RecipeShop } from './use-recipe-shop'

// What's next for a recipe: to list its food, then to cook it, which is there
// from the start for a cook who needn't shop. While either is underway, how far
// along it is, and the way to stop. Stopping a shop takes its groceries off the
// list and it off the dinners; stopping a cook keeps both, and what's ticked.
export function useNext(recipeId: string, steps: string[], shop: RecipeShop) {
	const sheet = useReadiness(recipeId, shop)
	const { cooking, reading, checked } = useTicks(recipeId, shop.signedIn)
	const dinner = useDinner(recipeId, shop.signedIn)
	const toDo = checkableStepIndexes(steps)
	const missing = sheet.missing.length

	// With what was just sent there, until the list is read again.
	const waiting =
		shop.waiting + sheet.listed.filter((row) => !row.onList).length

	function now() {
		if (!sheet.known || reading) return undefined

		if (cooking)
			return {
				at: 'cooking' as const,
				done: toDo.filter((index) => checked.has(`s${index}`)).length,
				all: toDo.length,
				stop: () => void dinner.stop(),
			}

		if (waiting && dinner.planned)
			return {
				at: 'shopping' as const,
				done: sheet.listed.filter((row) => row.onList?.inCart).length,
				all: sheet.listed.length,
				stop: () => void dinner.remove(),
			}

		return { at: missing ? ('buy' as const) : ('ready' as const) }
	}

	return {
		sheet,
		cooking,
		planned: dinner.planned,
		missing,
		now: now(),
		start: () => void sheet.start(),
	}
}

export type Next = ReturnType<typeof useNext>

// "cooking · 2 of 5 done", or "shopping · all got".
export const progressWords = (now: {
	at: 'cooking' | 'shopping'
	done: number
	all: number
}) => {
	const said = now.at === 'cooking' ? 'done' : 'got'

	if (!now.all) return now.at

	return `${now.at} · ${now.done === now.all ? `all ${said}` : `${now.done} of ${now.all} ${said}`}`
}
