import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useOptimistic, useTransition } from 'react'
import { toast } from 'sonner'

import { recipeLinesGoing } from '@/lib/groceries/server'
import { removeSavedRecipe, saveRecipe } from '@/lib/recipes/server'

import { groceryCountKey } from '../groceries/added'

// Someone else's recipe, on this cook's shelf or off it. Changing it shows at
// the tap, and stays until the recipe is read again; a failure shows what
// the server still has.
export function useSaveRecipe(
	recipe: { id: string; saved: boolean },
	// Reads again what the caller keeps of it, done once it's on screen.
	refresh: () => Promise<void>,
) {
	const client = useQueryClient()
	const [saved, showSaved] = useOptimistic(recipe.saved)
	const [updating, startUpdate] = useTransition()

	// Taken off, its foods still on the grocery list can go with it.
	function toggle(groceries = false) {
		startUpdate(async () => {
			showSaved(!saved)

			try {
				if (saved) {
					const removed = await removeSavedRecipe({
						data: { id: recipe.id, groceries },
					})

					if (!removed) throw new Error('recipe could not be removed')

					// The list and what's in progress may have changed with it.
					void Promise.all([
						client.invalidateQueries({ queryKey: ['groceries'] }),
						client.invalidateQueries({ queryKey: groceryCountKey }),
						client.invalidateQueries({ queryKey: ['plans'] }),
					])
				} else await saveRecipe({ data: { id: recipe.id } })
				toast.success(
					saved ? 'removed from your recipes' : 'saved to your recipes',
				)
			} catch {
				toast.error("couldn't update your recipes — try again")
			}

			// The change is made; a failed read only leaves the page as it was.
			await refresh().catch(() => undefined)
		})
	}

	return { saved, updating, toggle }
}

// How many lines would leave the grocery list with a recipe: only ones it
// made that no other recipe or the cook's own typing has a claim on.
export const useLinesGoing = (recipeId: string | undefined, asked: boolean) =>
	useQuery({
		queryKey: ['groceries', 'going', recipeId],
		queryFn: () => recipeLinesGoing({ data: { recipeId: recipeId ?? '' } }),
		enabled: asked && !!recipeId,
		staleTime: 0,
	})

// What letting a recipe go means: one from the web only comes off this cook's
// shelf; one they wrote is gone.
export const goingWords = (shared: boolean) =>
	shared
		? {
				verb: 'remove',
				says: 'it comes off your shelf, along with your notes. the recipe stays up for everyone else, and you can save it again.',
			}
		: {
				verb: 'delete',
				says: 'this deletes the recipe and your notes for good. there is no undo.',
			}
