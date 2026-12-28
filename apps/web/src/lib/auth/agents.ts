import { serverEnv as env } from '@/env.server'

// Where agents reach cocochef. In development the public address is the
// workspace's, not the port Better Auth is told.
export const agentOrigin = new URL(
	(env.APP_ENV === 'development' && env.BASE_URL) || env.BETTER_AUTH_URL,
).origin

// What an agent's token is good for, and who signs it.
export const agentResource = `${agentOrigin}/mcp`

export const agentIssuer = `${agentOrigin}/api/auth`

// See the kitchen; and keep doing so without asking again.
export const kitchenRead = 'kitchen:read'

export const agentScopes = [kitchenRead, 'offline_access'] as const
