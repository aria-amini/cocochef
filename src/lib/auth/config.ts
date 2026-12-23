import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import * as Sentry from '@sentry/tanstackstart-react'
import { betterAuth } from 'better-auth'
import { oAuthProxy } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'

import { getDb } from '@/db/connection'
import { account, session, user, verification } from '@/db/schema'
import { serverEnv as env } from '@/env.server'

import { proxyCredentials, proxyUrls } from './proxy-config'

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
			schema: { account, session, user, verification },
		}),
		emailAndPassword: { enabled: true, autoSignIn: true },
		// Settings deletes the account. A session older than a day must sign in
		// again first. The account is gone before Better Auth's own delete, which
		// then only clears the session cookie: its delete is several statements,
		// and this one is a single transaction.
		user: {
			deleteUser: {
				enabled: true,
				beforeDelete: async ({ id }) => {
					const { deleteAccount } = await import('./delete-account')

					await deleteAccount(id)
				},
				// The account is gone by now, so slow or failing storage is not
				// the cook's to wait for or see: the hourly run tries again.
				afterDelete: async () => {
					void import('./delete-account')
						.then(({ cleanUpPhotos }) => cleanUpPhotos())
						.catch(Sentry.captureException)
				},
			},
		},
		session: {
			// A cook stays signed in as on Reddit or YouTube: a session lasts a
			// year, and each day it is used pushes that back again. Better
			// Auth's 7 days signed out anyone who skipped a week. Deleting the
			// account still asks for a sign-in from the last day.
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
			tanstackStartCookies(),
		],
	})
}

let auth: ReturnType<typeof createAuth> | undefined

export function getAuth() {
	auth ??= createAuth()

	return auth
}
