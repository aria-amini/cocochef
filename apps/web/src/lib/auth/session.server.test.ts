import { expect, test, vi } from 'vite-plus/test'

import { getMemberId, requireAccountId } from './session'

const asked = vi.hoisted(() => ({
	request: new Request('http://localhost'),
	status: 200,
}))

vi.mock('@tanstack/react-start/server', () => ({
	getRequest: () => asked.request,
	setResponseStatus: (status: number) => {
		asked.status = status
	},
}))

vi.mock('./config', () => ({
	getAuth: () => ({
		api: {
			getSession: async ({ headers }: { headers: Headers }) => {
				const id = headers.get('cookie')

				return id ? { user: { id, isAnonymous: id === 'guest' } } : null
			},
		},
	}),
}))

const ask = (headers: Record<string, string>) => {
	asked.request = new Request('http://localhost', { headers })
	asked.status = 200

	return requireAccountId('keep a grocery list')
}

test('a change is taken only as the cook who made it', async () => {
	// The phone app, and pages open since before, don't say who.
	expect(await ask({ cookie: 'ana' })).toBe('ana')
	expect(await ask({ cookie: 'ana', 'x-cocochef-cook': 'ana' })).toBe('ana')
	expect(asked.status).toBe(200)

	for (const headers of [{ cookie: 'ben', 'x-cocochef-cook': 'ana' }, {}]) {
		await expect(ask(headers)).rejects.toThrow('sign in to keep a grocery list')
		expect(asked.status).toBe(401)
	}
})

test('a guest keeps things, but is not an account', async () => {
	expect(await ask({ cookie: 'guest' })).toBe('guest')
	expect(await getMemberId()).toBeNull()

	await ask({ cookie: 'ana' })
	expect(await getMemberId()).toBe('ana')
})
