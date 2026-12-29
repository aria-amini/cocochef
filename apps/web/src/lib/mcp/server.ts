import { verifyOAuthQueryParams } from '@better-auth/oauth-provider'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { z } from 'zod'

import { agentResource } from '@/lib/auth/agents'
import { getAuth } from '@/lib/auth/config'
import { getAccountId, requireAccountId } from '@/lib/auth/session'

import { dropAgentForUser, listAgentsForUser } from './consent.server'

// Where an answer goes, in words a cook can check: a site's host, or the
// whole address when it opens an app.
function placeOf(address: string) {
	try {
		const url = new URL(address)

		if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
			return 'an app on this computer'

		return url.protocol === 'https:' ? url.host : address
	} catch {
		return address
	}
}

// Who is asking to see the kitchen, from the signed request the sign-in
// route passed on; null when it was changed or has run out.
export const readAgentRequest = createServerFn({ method: 'GET' })
	.validator(z.object({ request: z.string().max(8000) }))
	.handler(async ({ data }) => {
		if (!(await getAccountId())) return null

		const auth = getAuth()
		const { secret } = await auth.$context

		if (!(await verifyOAuthQueryParams(data.request, secret))) return null

		const query = new URLSearchParams(data.request)
		const clientId = query.get('client_id') ?? ''

		const client = await auth.api
			.getOAuthClientPublic({
				query: { client_id: clientId },
				headers: getRequest().headers,
			})
			.catch(() => null)

		if (!client) return null

		return {
			// It names itself, so the page never vouches for it.
			name: client.client_name?.slice(0, 80) ?? 'an app',
			goesTo: placeOf(query.get('redirect_uri') ?? ''),
			site: clientId.startsWith('https://') ? placeOf(clientId) : null,
		}
	})

// The address a cook gives an agent.
export const readAgentAddress = createServerFn({ method: 'GET' }).handler(
	() => agentResource,
)

export const listAgents = createServerFn({ method: 'GET' }).handler(
	async () => {
		const accountId = await getAccountId()

		if (!accountId) return []

		return (await listAgentsForUser(accountId)).map((agent) => ({
			clientId: agent.clientId,
			name: agent.name ?? 'an app',
			// Every place it may send an answer, since any could be the one used.
			goesTo: [...new Set(agent.redirectUris.map(placeOf))].join(', '),
		}))
	},
)

export const dropAgent = createServerFn({ method: 'POST' })
	.validator(z.object({ clientId: z.string().min(1).max(2000) }))
	.handler(async ({ data }) =>
		dropAgentForUser(
			await requireAccountId('disconnect an agent'),
			data.clientId,
		),
	)
