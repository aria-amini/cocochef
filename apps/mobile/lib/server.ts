import { sizedPhoto, type PhotoWidth } from '@cocochef/shared/photos/sized'

// Production, unless .env.local names a dev server.
export const serverUrl = (
	process.env.EXPO_PUBLIC_API_URL ?? 'https://cocochef.ariaamini.com'
).replace(/\/+$/, '')

const defaultTimeoutMs = 20_000

export class ServerError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message)
	}
}

export async function send(
	path: string,
	{
		method = 'GET',
		token,
		body,
		timeoutMs = defaultTimeoutMs,
		signal,
	}: {
		method?: string
		token?: string | null
		body?: unknown
		timeoutMs?: number
		// The caller's own way to give up sooner.
		signal?: AbortSignal | undefined
	} = {},
) {
	const giveUp = new AbortController()
	const stop = () => giveUp.abort()
	const timer = setTimeout(stop, timeoutMs)

	signal?.addEventListener('abort', stop)

	try {
		const response = await fetch(`${serverUrl}${path}`, {
			method,
			// iOS keeps cookies by itself. The token is the only sign-in here.
			credentials: 'omit',
			signal: giveUp.signal,
			headers: {
				accept: 'application/json',
				...(body === undefined ? {} : { 'content-type': 'application/json' }),
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		})

		const text = await response.text()

		return { response, text }
	} catch {
		// It may still go through: asked again at once, it could be done twice.
		throw new ServerError(
			giveUp.signal.aborted
				? 'that took too long — look for it in a minute before trying again'
				: "can't reach cocochef",
			0,
		)
	} finally {
		clearTimeout(timer)
		signal?.removeEventListener('abort', stop)
	}
}

const reachable = (url: string) =>
	url.startsWith('/') ? `${serverUrl}${url}` : url

// A recipe's photo at a width, wherever it is kept.
export const photoUrl = (image: string, width: PhotoWidth) =>
	reachable(sizedPhoto(image, width))

export const fullPhotoUrl = reachable
