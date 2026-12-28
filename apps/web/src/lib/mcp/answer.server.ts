import { createMcpProtectedRequestHandler } from '@better-auth/mcp'
import { createMcpHandler } from '@modelcontextprotocol/server'
import * as Sentry from '@sentry/tanstackstart-react'
import { createDpopReplayStore } from 'better-auth/oauth2'
import { z } from 'zod'

import { agentIssuer, agentResource, kitchenRead } from '@/lib/auth/agents'
import { getAuth } from '@/lib/auth/config'
import { actFor } from '@/lib/auth/session'
import { rateLimit } from '@/lib/import/rate-limit'

import { agentAllowed } from './consent.server'
import { kitchenServer } from './tools.server'

// Whose kitchen, which app is asking, and since when it could.
const agentClaims = z.object({
	sub: z.string(),
	azp: z.string(),
	iat: z.number(),
})

const refuse = (status: number, message: string) =>
	Response.json(
		{ jsonrpc: '2.0', error: { code: -32_000, message }, id: null },
		{ status },
	)

// An agent's request, answered for the cook its token names. Only a token
// made for this address opens it, never a cookie or the phone's, and only
// while that cook's yes stands.
export async function answerAgent(request: Request) {
	const answer = createMcpProtectedRequestHandler(
		{
			audience: agentResource,
			issuer: agentIssuer,
			// Asked for by address, since Better Auth finds its own only when it
			// has one host; kept for minutes at a time.
			jwksUrl: `${agentIssuer}/jwks`,
			jwtVerifyOptions: {
				typ: 'at+jwt',
				requiredClaims: ['sub', 'azp', 'iat'],
			},
			requiredScopes: [kitchenRead],
			dpop: { replayStore: createDpopReplayStore(await getAuth().$context) },
		},
		async (allowed, claims) => {
			const { sub: userId, azp: clientId, iat } = agentClaims.parse(claims)

			if (!(await agentAllowed(userId, clientId, iat)))
				return refuse(403, 'the cook disconnected this app')

			try {
				rateLimit(`agent:${userId}`, 120)
			} catch {
				return refuse(429, 'too many requests: wait a minute')
			}

			actFor(userId)

			return createMcpHandler(() => kitchenServer(userId), {
				onerror: (error) => Sentry.captureException(error),
			}).fetch(allowed)
		},
	)

	return answer(request)
}
