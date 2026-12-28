import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { authClient } from '@/lib/auth/client'
import {
	getMyRecipeShare,
	getMySharingProfile,
	updateRecipeShare,
} from '@/lib/sharing/server'

export const visibilities = [
	{
		value: 'private',
		says: 'only you; no working sharing link',
	},
	{
		value: 'public',
		says: 'listed on your profile; search engines may index it',
	},
] as const

// Who can read a recipe of the cook's own, and its address once it's public,
// which needs a public profile to sit under.
export function useRecipeShare(recipeId: string) {
	const account = authClient.useSession().data?.user
	const client = useQueryClient()

	const profile = useQuery({
		queryKey: ['sharing-profile', account?.id],
		queryFn: () => getMySharingProfile(),
	})

	const shareKey = ['recipe-share', account?.id, recipeId]

	const share = useQuery({
		queryKey: shareKey,
		queryFn: () => getMyRecipeShare({ data: { id: recipeId } }),
	})

	const update = useMutation({
		mutationFn: updateRecipeShare,
		onSuccess: (value) => client.setQueryData(shareKey, value),
	})

	const visibility = share.data?.visibility === 'public' ? 'public' : 'private'

	return {
		profile,
		share,
		update,
		visibility,
		setVisibility: (next: 'private' | 'public', onSaved?: () => void) =>
			update.mutate(
				{ data: { recipeId, visibility: next } },
				{ onSuccess: () => onSaved?.() },
			),
		path:
			visibility === 'public' && profile.data && share.data
				? `/${profile.data.handle}/${share.data.slug}`
				: undefined,
	} as const
}
