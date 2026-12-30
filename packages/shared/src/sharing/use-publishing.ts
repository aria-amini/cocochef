import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { openSharingProfile, publishRecipes } from '@/lib/sharing/server'

import type { ShelfRecipe } from '../recipes/shelf'

// Finished recipes the cook made. One saved from a site or another cook is
// theirs, and public already.
export const shareable = (
	recipes: readonly ShelfRecipe[],
	me: string | null | undefined,
) =>
	recipes.filter((recipe) => recipe.finalizedAt && !!me && recipe.userId === me)

// Picking which recipes are in the cook's gallery. Only what's changed is
// held, and nothing is public, or stops being, until it's saved.
export function usePublishing({
	recipes,
	flipped,
	onFlip,
	onSaved,
}: {
	recipes: readonly ShelfRecipe[]
	// The recipes changed so far.
	flipped: readonly string[]
	onFlip: (flipped: string[]) => void
	onSaved: (handle: string, listed: number) => Promise<void>
}) {
	const client = useQueryClient()

	const profile = useQuery({
		queryKey: ['sharing-profile', 'open'],
		queryFn: () => openSharingProfile(),
		staleTime: 0,
	})

	const wasPublic = (recipe: ShelfRecipe) => recipe.visibility === 'public'

	const isPublic = (recipe: ShelfRecipe) =>
		wasPublic(recipe) !== flipped.includes(recipe.id)

	const listed = recipes.filter(isPublic).length
	const all = recipes.length > 0 && listed === recipes.length

	const adding = recipes.filter(
		(recipe) => isPublic(recipe) && !wasPublic(recipe),
	)

	const removing = recipes.filter(
		(recipe) => wasPublic(recipe) && !isPublic(recipe),
	)

	const save = useMutation({
		mutationFn: async () => {
			const { handle } = await publishRecipes({
				data: {
					publish: adding.map((recipe) => recipe.id),
					unpublish: removing.map((recipe) => recipe.id),
				},
			})

			// Each recipe's page says who can read it, and settings if the gallery
			// is up.
			for (const key of ['recipe', 'recipe-share', 'sharing-profile'])
				void client.invalidateQueries({ queryKey: [key] })

			await onSaved(handle, listed)
		},
	})

	// Every one in the gallery, or once they all are, none.
	const allFlipped = recipes
		.filter((recipe) => wasPublic(recipe) === all)
		.map((recipe) => recipe.id)

	return {
		handle: profile.data?.handle,
		isPublic,
		listed,
		all,
		// Whether the gallery has anything in it, as it stands.
		live: recipes.some(wasPublic),
		// What saving changes.
		adding: adding.length,
		removing: removing.length,
		toggle: ({ id }: ShelfRecipe) =>
			onFlip(
				flipped.includes(id)
					? flipped.filter((each) => each !== id)
					: [...flipped, id],
			),
		// Whether that changes anything there is to save.
		toggleAll: () => {
			onFlip(allFlipped)

			return allFlipped.length > 0
		},
		save,
	}
}
