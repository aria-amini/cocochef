import { randomInt } from 'node:crypto'

import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { mcp } from '@better-auth/mcp'
import { phoneClientId } from '@cocochef/shared/phone/contract'
import { betterAuth } from 'better-auth'
import {
	anonymous,
	bearer,
	deviceAuthorization,
	jwt,
	oAuthProxy,
} from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'

import { getDb } from '@/db/connection'
import * as schema from '@/db/schema/auth'
import { serverEnv as env } from '@/env.server'

import { agentIssuer, agentResource, agentScopes } from './agents'
import { moveGuest } from './move-guest'
import { proxyCredentials, proxyUrls } from './proxy-config'

// Letters alone, without the two that look like digits: the code travels in a
// link, where one such as 23456789 or 2E234567 would be read as a number.
const codeLetters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

const makeUserCode = () =>
	Array.from(
		{ length: 8 },
		() => codeLetters[randomInt(codeLetters.length)],
	).join('')

const appUrl = new URL(env.BETTER_AUTH_URL)

const appOrigin = appUrl.origin

export const allowedHosts = [
	'127.0.0.1:*',
	'localhost:*',
	'*.localhost',
	'*.localhost:*',
	'*.lvh.ariaamini.com',
	'*.dev.ariaamini.com',
	'cocochef.ariaamini.com',
	'cocochef.beta.ariaamini.com',
	'cocochef-*.up.railway.app',
	// The domains the service generated while it was called dutch-oven. They
	// stay in service for production, staging and existing previews.
	'dutch-oven-*.up.railway.app',
	'app-dutch-oven-*.up.railway.app',
]

function createAuth() {
	const {
		clientId: googleClientId,
		clientSecret: googleClientSecret,
		proxySecret,
	} = proxyCredentials({
		appEnv: env.APP_ENV,
		brokerUrl: env.OAUTH_BROKER_URL,
		standard: {
			clientId: env.GOOGLE_CLIENT_ID,
			clientSecret: env.GOOGLE_CLIENT_SECRET,
			proxySecret: env.OAUTH_PROXY_SECRET,
		},
		broker: {
			clientId: env.OAUTH_BROKER_GOOGLE_CLIENT_ID,
			clientSecret: env.OAUTH_BROKER_GOOGLE_CLIENT_SECRET,
			proxySecret: env.OAUTH_BROKER_SECRET,
		},
	})

	// Every environment using a proxy must share that proxy’s secret.
	if (
		googleClientId &&
		googleClientSecret &&
		!proxySecret &&
		(env.APP_ENV !== 'development' || env.OAUTH_BROKER_URL)
	) {
		throw new Error(
			'OAUTH_PROXY_SECRET is not set. Google sign-in needs the same value as its OAuth proxy.',
		)
	}

	return betterAuth({
		appName: 'cocochef',
		baseURL: {
			allowedHosts,
			protocol: 'auto',
			fallback: appOrigin,
		},
		secret: env.BETTER_AUTH_SECRET,
		// Railway's edge overwrites X-Real-IP with the client address. Its
		// X-Forwarded-For can hold several hops, which Better Auth refuses to
		// guess at, so every request shared one rate-limit bucket. Only X-Real-IP
		// is trusted: a request that skips the edge has no trusted address and
		// falls back to the shared bucket instead of picking its own key.
		advanced: { ipAddress: { ipAddressHeaders: ['x-real-ip'] } },
		database: drizzleAdapter(getDb(), {
			provider: 'pg',
			schema,
		}),
		emailAndPassword: { enabled: true, autoSignIn: true },
		session: {
			// A cook stays signed in as on Reddit or YouTube: a session lasts a
			// year, and each day it is used pushes that back again. Better
			// Auth's 7 days signed out anyone who skipped a week.
			expiresIn: 365 * 24 * 60 * 60,
			updateAge: 24 * 60 * 60,
			// Every server function reads the session. The cache answers from a
			// signed cookie instead of two database reads. Signing out clears it;
			// a session revoked from another device lasts up to five more minutes.
			cookieCache: { enabled: true, maxAge: 5 * 60 },
		},
		socialProviders:
			googleClientId && googleClientSecret
				? {
						google: {
							clientId: googleClientId,
							clientSecret: googleClientSecret,
						},
					}
				: {},
		// Agents are the only ones given signed tokens, by the OAuth routes; this
		// one would sign any session in the same key.
		disabledPaths: ['/token'],
		plugins: [
			// Keep production on its own proxy; trusted development and preview
			// environments can opt into the shared broker independently.
			oAuthProxy({
				...proxyUrls({
					appEnv: env.APP_ENV,
					appOrigin,
					brokerUrl: env.OAUTH_BROKER_URL,
					workspaceUrl: env.BASE_URL,
				}),
				secret: proxySecret,
			}),
			// A visitor who keeps something gets a guest session (./guest.ts). Signing
			// up or in, by any way, moves what they made to that account.
			anonymous({
				generateName: () => 'guest',
				onLinkAccount: ({ anonymousUser, newUser }) =>
					moveGuest(anonymousUser.user.id, newUser.user.id),
				// The move does, in the one transaction.
				disableDeleteAnonymousUser: true,
			}),
			// The phone app signs in by opening /settings/phone in the browser, where the
			// cook approves it with whatever sign-in they use, and then keeps its
			// session as a token rather than a cookie.
			deviceAuthorization({
				verificationUri: '/settings/phone',
				expiresIn: '10m',
				interval: '2s',
				generateUserCode: makeUserCode,
				validateClient: (clientId) => clientId === phoneClientId,
			}),
			bearer(),
			// Agents sign in with OAuth, to see a kitchen through /mcp and nothing
			// else of the account (src/lib/mcp). The cook says yes on
			// /settings/agent.
			jwt({ disableSettingJwtHeader: true, jwt: { issuer: agentIssuer } }),
			mcp({
				resource: agentResource,
				loginPage: '/api/agent/sign-in',
				consentPage: '/api/agent/approve',
				scopes: [...agentScopes],
				// Most agents still introduce themselves this way. Any may, under any
				// name, so the approval page says where the answer goes instead.
				allowDynamicClientRegistration: true,
				allowUnauthenticatedClientRegistration: true,
				clientRegistrationDefaultApplicationType: 'infer',
			}),
			cimd({
				fetchClientMetadataResource,
				metadataProfile: 'mcp-2026-07-28',
			}),
			tanstackStartCookies(),
		],
	})
}

let auth: ReturnType<typeof createAuth> | undefined

export function getAuth() {
	auth ??= createAuth()

	return auth
}
