import { toast } from 'sonner'

import { undoToast } from '../utils/undo-toast'
import { usePlan, usePlanWrites } from './use-plans'
import { useTicks } from './use-ticks'

// Whether a recipe is one of the cook's dinners and on the stove, and the
// quieter ways to change that: taken off, and stopped partway.
export function useDinner(recipeId: string, signedIn: boolean) {
	const plan = usePlan(recipeId, signedIn)
	const { cooking } = useTicks(recipeId, signedIn)
	const plans = usePlanWrites()

	const failed = () => toast.error("couldn't save that — try again")
	const notUndone = () => toast.error("couldn't undo that — try again")

	async function remove() {
		const before = plan.data

		if (!before) return

		try {
			const groceries = await plans.remove(recipeId)

			undoToast(
				groceries?.lines.length
					? 'off your dinners, with its groceries'
					: 'off your dinners',
				() => void plans.putBack(recipeId, before, groceries).catch(notUndone),
			)
		} catch {
			failed()
		}
	}

	async function stop() {
		try {
			await plans.pause(recipeId)
			undoToast(
				'stopped cooking',
				() => void plans.start(recipeId).catch(notUndone),
			)
		} catch {
			failed()
		}
	}

	return {
		planned: !!plan.data,
		cooking,
		remove,
		stop,
	}
}
