import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
	getMyGroceryShare,
	shareGroceries,
	stopSharingGroceries,
} from '@/lib/groceries/server'

const shareKey = ['grocery-share']

// The list's one read-only link: read, made, and stopped for good.
export function useGroceryShare(onStopped?: () => void) {
	const client = useQueryClient()

	const share = useQuery({
		queryKey: shareKey,
		queryFn: () => getMyGroceryShare(),
	})

	const start = useMutation({
		mutationFn: () => shareGroceries(),
		onSuccess: async (value) => {
			// A read already under way would land the old state over this one.
			await client.cancelQueries({ queryKey: shareKey })
			client.setQueryData(shareKey, value)

			// Only a failed stop: one still running keeps its state.
			if (stop.isError) stop.reset()
		},
	})

	const stop = useMutation({
		mutationFn: () => stopSharingGroceries(),
		onSuccess: async () => {
			await client.cancelQueries({ queryKey: shareKey })
			client.setQueryData(shareKey, null)

			if (start.isError) start.reset()

			onStopped?.()
		},
	})

	return { share, start, stop }
}
