import { useQuery } from '@tanstack/react-query'

import { authClient } from '@/lib/auth/client'

import { listAgents } from './server'

export const agentsKey = ['connected-agents']

// The agents that can see this kitchen. Kept per account, and asked for only once
// the session says who it is.
export function useAgents() {
	const user = authClient.useSession().data?.user

	return useQuery({
		queryKey: [...agentsKey, user?.id],
		queryFn: () => listAgents(),
		enabled: !!user && !user.isAnonymous,
		staleTime: 30_000,
	})
}
