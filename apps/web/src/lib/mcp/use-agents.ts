import { useQuery } from '@tanstack/react-query'

import { authClient } from '@/lib/auth/client'

import { listAgents } from './server'

export const agentsKey = ['connected-agents']

// The agents that can see this kitchen. Kept per account, and asked for only once
// the session says who it is.
export function useAgents() {
	const userId = authClient.useSession().data?.user.id

	return useQuery({
		queryKey: [...agentsKey, userId],
		queryFn: () => listAgents(),
		enabled: !!userId,
		staleTime: 30_000,
	})
}
