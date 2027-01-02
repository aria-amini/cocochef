import { expect, test, vi } from 'vite-plus/test'

import { requireAccountId } from './session'

const asked = vi.hoisted(() => ({ request: new Request('http://localhost') }))

vi.mock('@tanstack/react-start/server', () => ({
	getRequest: () => asked.request,
}))

vi.mock('./config', () => ({
	getAuth: () => ({
		api: {
			getSession: async ({ headers }: { headers: Headers }) => {
				const id = headers.get('cookie')

				return id ? { user: { id } } : null
			},
		},
	}),
}))

const ask = (headers: Record<string, string>) => {
	asked.request = new Request('http://localhost', { headers })

	return requireAccountId('keep a grocery list')
}

test('a change is taken only as the cook who made it', async () => {
	// The phone app, and pages open since before, don't say who.
	expect(await ask({ cookie: 'ana' })).toBe('ana')
	expect(await ask({ cookie: 'ana', 'x-cocochef-cook': 'ana' })).toBe('ana')

	for (const headers of [{ cookie: 'ben', 'x-cocochef-cook': 'ana' }, {}])
		await expect(ask(headers)).rejects.toMatchObject({
			message: 'sign in to keep a grocery list',
			status: 401,
		})
})
