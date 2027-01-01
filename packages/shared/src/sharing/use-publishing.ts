import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { openSharingProfile, publishRecipes } from '@/lib/sharing/server'

import type { ShelfRecipe } from '../recipes/shelf'
import { goingPrivate } from './going-private'

// The cook's gallery as it will show, made from their name if they have none.
export const galleryKey = ['sharing-profile', 'open'] as const

// Finished recipes the cook made. One saved from a site or another cook is
// theirs, and public already.
export const shareable = (
	recipes: readonly ShelfRecipe[],
	me: string | null | undefined,
) =>
	recipes.filter((recipe) => recipe.finalizedAt && !!me && recipe.userId === me)

// Whether each recipe changed so far is to be public, by its id. What's wanted,
// not that it's changed: one made public from its own page meanwhile stays so.
export type Picks = Readonly<Record<string, boolean>>

// Picking which recipes are in the cook's gallery. Only what's changed is
// held, and nothing is public, or stops being, until it's saved.
export function usePublishing({
	recipes,
	picks,
	onPick,
	onSaved,
}: {
	recipes: readonly ShelfRecipe[]
	// The recipes changed so far.
	picks: Picks
	onPick: (picks: Picks) => void
	onSaved: (handle: string, listed: number) => Promise<void>
}) {
	const client = useQueryClient()

	const profile = useQuery({
		queryKey: galleryKey,
		queryFn: () => openSharingProfile(),
		staleTime: 0,
	})

	const wasPublic = (recipe: ShelfRecipe) => recipe.visibility === 'public'

	const isPublic = (recipe: ShelfRecipe) =>
		picks[recipe.id] ?? wasPublic(recipe)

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

	// Whose name they go under could not be read, or not yet.
	const unnamed =
		profile.isFetching ||
		(profile.isError ? ('failed' as const) : !profile.data)

	return {
		handle: profile.data?.handle,
		name: profile.data?.displayName,
		unnamed,
		// Nothing goes public before the name it's under is shown.
		blocked: adding.length > 0 && !!unnamed,
		readName: () => void profile.refetch(),
		isPublic,
		listed,
		all,
		// Whether the gallery has anything in it, as it stands.
		live: recipes.some(wasPublic),
		// Whether saving changes anything.
		changed: adding.length + removing.length > 0,
		// What it changes, asked before it's done: either way has a catch for
		// others.
		ask: {
			title:
				adding.length && removing.length
					? `make ${adding.length} public and ${removing.length} private`
					: adding.length
						? `make ${adding.length} public`
						: `make ${removing.length} private`,
			button:
				adding.length && removing.length
					? 'save changes'
					: adding.length
						? `make ${adding.length} public`
						: `make ${removing.length} private`,
			says: [
				adding.length &&
					'anyone will be able to read what you make public. your notes and cooking history stay private.',
				removing.length && goingPrivate,
			]
				.filter(Boolean)
				.join(' '),
		},
		toggle: (recipe: ShelfRecipe) =>
			onPick({ ...picks, [recipe.id]: !isPublic(recipe) }),
		// Every one in the gallery, or once they all are, none. Whether that changes
		// anything there is to save.
		toggleAll: () => {
			onPick(Object.fromEntries(recipes.map(({ id }) => [id, !all])))

			return recipes.some((recipe) => wasPublic(recipe) === all)
		},
		save,
	}
}
