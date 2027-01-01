import { createHash } from 'node:crypto'

import { afterEach, describe, expect, inject, test, vi } from 'vite-plus/test'

const site = vi.hoisted(() => ({ url: '', databaseUrl: '' }))

vi.mock('@/env.server', () => ({
	serverEnv: {
		APP_ENV: 'test',
		BETTER_AUTH_SECRET: 'test-only-better-auth-secret-not-for-real-use',
		get BETTER_AUTH_URL() {
			return site.url
		},
		get DATABASE_URL() {
			return site.databaseUrl
		},
	},
}))

// It keeps the cook beside TanStack Start's own request, which a test has none
// of.
vi.mock('@/lib/auth/session', () => ({ actFor: () => {} }))

// Each site reads its address as it loads, so load it again for each.
async function open(origin: string) {
	site.url = origin
	site.databaseUrl = inject('dbUri')
	vi.resetModules()

	const { getAuth } = await import('@/lib/auth/config')
	const { answerAgent } = await import('./answer.server')

	const ask = (path: string, init?: RequestInit) => {
		const request = new Request(new URL(path, origin), init)
		request.headers.set('host', new URL(origin).host)
		request.headers.set('origin', origin)

		return new URL(request.url).pathname === '/mcp'
			? answerAgent(request)
			: getAuth().handler(request)
	}

	// The site fetches its own keys by address. Any other fails.
	vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init)

		if (new URL(request.url).origin !== origin)
			throw new Error(`asked another site: ${request.url}`)

		return ask(request.url, { headers: request.headers })
	})

	return ask
}

type Ask = Awaited<ReturnType<typeof open>>

type Json = string | boolean | number | Json[] | { [name: string]: Json }

const json = (body: Json, headers = {}) => ({
	method: 'POST',
	headers: { 'Content-Type': 'application/json', ...headers },
	body: JSON.stringify(body),
})

const call = (method: string, params: Json, token = '') =>
	json(
		{ jsonrpc: '2.0', id: 1, method, params },
		{
			Accept: 'application/json, text/event-stream',
			Authorization: token && `Bearer ${token}`,
		},
	)

const initialize = (token?: string) =>
	call(
		'initialize',
		{
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test', version: '1' },
		},
		token,
	)

// What an agent does to get in: register, have a new cook say yes, and trade
// the code for a token.
async function signIn(ask: Ask, resource: string) {
	const redirectUri = 'https://agent.example/callback'
	const verifier = 'v'.repeat(64)

	const registered = await ask(
		'/api/auth/oauth2/register',
		json({
			client_name: 'Test Agent',
			redirect_uris: [redirectUri],
			token_endpoint_auth_method: 'none',
		}),
	)

	const { client_id: clientId } = await registered.json()

	const joined = await ask(
		'/api/auth/sign-up/email',
		json({
			name: 'Test Cook',
			email: `${crypto.randomUUID()}@example.com`,
			password: 'only-for-this-test',
		}),
	)

	const cookie = joined.headers
		.getSetCookie()
		.map((line) => line.split(';')[0])
		.join('; ')

	const asked = await ask(
		`/api/auth/oauth2/authorize?${new URLSearchParams({
			client_id: clientId,
			redirect_uri: redirectUri,
			response_type: 'code',
			scope: 'kitchen:read',
			state: 'state',
			resource,
			code_challenge: createHash('sha256').update(verifier).digest('base64url'),
			code_challenge_method: 'S256',
		})}`,
		{ headers: { cookie } },
	)

	const approval = new URL(asked.headers.get('location') ?? '', site.url)

	const approved = await ask(
		'/api/auth/oauth2/consent',
		json({ accept: true, oauth_query: approval.search.slice(1) }, { cookie }),
	)

	const { url } = await approved.json()

	const traded = await ask('/api/auth/oauth2/token', {
		method: 'POST',
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			client_id: clientId,
			redirect_uri: redirectUri,
			code: new URL(url).searchParams.get('code') ?? '',
			code_verifier: verifier,
			resource,
		}),
	})

	const { access_token: token } = await traded.json()

	return String(token)
}

const real = 'https://cocochef.ariaamini.com'

const beta = 'https://cocochef.beta.ariaamini.com'

afterEach(() => {
	vi.unstubAllGlobals()
})

describe.for([real, beta])('an agent at %s', (origin) => {
	test('is sent to that site to sign in', async () => {
		const ask = await open(origin)

		const resource = await ask('/.well-known/oauth-protected-resource')

		expect(await resource.json()).toMatchObject({
			resource: `${origin}/mcp`,
			authorization_servers: [`${origin}/api/auth`],
		})

		const server = await ask('/api/auth/.well-known/oauth-authorization-server')

		expect(await server.json()).toMatchObject({
			issuer: `${origin}/api/auth`,
			token_endpoint: `${origin}/api/auth/oauth2/token`,
			jwks_uri: `${origin}/api/auth/jwks`,
		})

		const refused = await ask('/mcp', initialize())

		expect(refused.status).toBe(401)
		expect(refused.headers.get('www-authenticate')).toContain(
			`resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
		)
	})

	test('gets in with the token that site gave it', async () => {
		const ask = await open(origin)
		const token = await signIn(ask, `${origin}/mcp`)

		const hello = await ask('/mcp', initialize(token))

		expect(hello.status).toBe(200)
		expect(await hello.text()).toContain('"name":"cocochef"')

		const tools = await ask('/mcp', call('tools/list', {}, token))

		expect(tools.status).toBe(200)
		expect(await tools.text()).toContain('"tools":[{')
	})
})

test('a token from one site does not open the other', async () => {
	const token = await signIn(await open(beta), `${beta}/mcp`)
	const ask = await open(real)

	expect((await ask('/mcp', initialize(token))).status).toBe(401)
})
