import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { authClient } from '@/lib/auth/client'
import {
	getMyRecipeShare,
	openSharingProfile,
	updateRecipeShare,
} from '@/lib/sharing/server'

import { galleryKey } from './use-publishing'

type Visibility = 'private' | 'public'

// What others lose when a recipe stops being public.
export const goingPrivate =
	'links you sent to a private recipe stop working, and cooks who saved one you made can’t open it.'

// Whether a recipe of the cook's own is in their gallery, for anyone to read.
export function useRecipeShare(recipeId: string) {
	const account = authClient.useSession().data?.user
	const client = useQueryClient()
	const shareKey = ['recipe-share', account?.id, recipeId]

	const share = useQuery({
		queryKey: shareKey,
		queryFn: () => getMyRecipeShare({ data: { id: recipeId } }),
	})

	const listed = share.data?.visibility === 'public'

	// Whose name it goes under, to be seen before anyone else can.
	const gallery = useQuery({
		queryKey: galleryKey,
		queryFn: () => openSharingProfile(),
		enabled: share.isSuccess && !listed,
		staleTime: 0,
	})

	const update = useMutation({
		mutationFn: (visibility: Visibility) =>
			updateRecipeShare({ data: { recipeId, visibility } }),
		onSuccess: (value) => client.setQueryData(shareKey, value),
	})

	return {
		share,
		update,
		listed,
		gallery,
		// Its address, putting it in the gallery first if it isn't there.
		publish: async () =>
			share.data?.path ?? (await update.mutateAsync('public'))?.path,
		unpublish: () => update.mutateAsync('private'),
	} as const
}
