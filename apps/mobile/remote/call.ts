import { fromJSON, type SerovalJSON } from 'seroval'

import { send, ServerError } from '~/lib/server'
import { expireToken, readToken } from '~/lib/token'

// Another site's page is read while the cook waits, sometimes twice; and a file
// holds every recipe there is.
const slow = /^(?:import\/|recipes\/(?:im|ex)portRecipes$)/

// Calls one of the website's server functions, at /api/v1/<module>/<name>.
async function call(path: string, data: unknown, signal?: AbortSignal) {
	const token = readToken()

	const { response, text } = await send(`/api/v1/${path}`, {
		method: 'POST',
		token,
		body: { data },
		signal,
		...(slow.test(path) ? { timeoutMs: 60_000 } : {}),
	})

	if (response.status === 401) expireToken(token)

	// Signed out while it was on its way. What the last cook asked for must not
	// go on, with its undo or its next step, as the one signed in now.
	if (readToken() !== token) throw new ServerError('signed out', 401)

	if (!response.ok) throw new ServerError(messageOf(text), response.status)

	return fromJSON(JSON.parse(text) as SerovalJSON)
}

function messageOf(text: string) {
	try {
		const { error } = JSON.parse(text) as { error?: string }

		return error ?? 'something went wrong'
	} catch {
		return 'something went wrong'
	}
}

// Stands in for a module of server functions. Metro hands this to whoever
// imports `@/lib/<module>/server` (metro.config.js), while TypeScript still
// reads the real module, so a call here is checked against the function the
// server runs.
export const remote = (module: string) =>
	new Proxy<Record<string, unknown>>(
		{},
		{
			get: (_, name) =>
				name === '__esModule'
					? true
					: typeof name === 'string'
						? (options?: { data?: unknown; signal?: AbortSignal }) =>
								call(`${module}/${name}`, options?.data, options?.signal)
						: undefined,
		},
	)
