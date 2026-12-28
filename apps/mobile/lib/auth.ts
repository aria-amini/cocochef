import { phoneClientId } from '@cocochef/shared/phone/contract'
// Signing in happens in the browser, with whatever the cook uses there: the
// app shows a code, the cook approves it at /settings/phone, and the app, which has
// been asking all along, is handed its token (RFC 8628).
import * as WebBrowser from 'expo-web-browser'
import { z } from 'zod'

import { send, ServerError, serverUrl } from '~/lib/server'

const started = z.object({
	device_code: z.string(),
	user_code: z.string(),
	expires_in: z.number(),
	interval: z.number(),
})

const granted = z.object({ access_token: z.string().min(1) })

const refused = z.object({ error: z.string() })

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

function parse(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return null
	}
}

export async function signInWithBrowser(onCode: (code: string) => void) {
	const { text } = await send('/api/auth/device/code', {
		method: 'POST',
		body: { client_id: phoneClientId },
	})

	const start = started.safeParse(parse(text))

	if (!start.success) throw new ServerError("sign-in isn't working", 0)

	const { device_code, user_code, expires_in, interval } = start.data
	const until = Date.now() + expires_in * 1000
	let browsing = true

	onCode(user_code)

	// Safari's own sign-in is shared with this window, so often there is only a
	// yes to press.
	void WebBrowser.openAuthSessionAsync(
		`${serverUrl}/settings/phone?user_code=${encodeURIComponent(user_code)}`,
		null,
	)
		.catch(() => undefined)
		.finally(() => {
			browsing = false
		})

	while (Date.now() < until) {
		// Read before asking: a yes can land just as the window closes, so the
		// server is asked once more after that before giving up.
		const last = !browsing

		await wait(interval * 1000 + 250)

		const token = await askForToken(device_code)

		if (token) {
			if (browsing) WebBrowser.dismissAuthSession()

			return token
		}

		if (last) return null
	}

	throw new ServerError('that code ran out, try again', 0)
}

// The token once it's approved, or null while the cook is still deciding.
async function askForToken(device_code: string) {
	let text: string

	try {
		;({ text } = await send('/api/auth/device/token', {
			method: 'POST',
			body: {
				grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
				device_code,
				client_id: phoneClientId,
			},
		}))
	} catch {
		// A dropped connection is no answer; the next ask may get one.
		return null
	}

	const body = parse(text)
	const token = granted.safeParse(body)

	if (token.success) return token.data.access_token

	const error = refused.safeParse(body).data?.error

	if (error === 'access_denied')
		throw new ServerError('you said no in the browser', 0)

	if (error === 'expired_token' || error === 'invalid_grant')
		throw new ServerError('that code ran out, try again', 0)

	return null
}

export const signOutToken = (token: string) =>
	send('/api/auth/sign-out', { method: 'POST', token, body: {} })

// Changes the cook's name or photo.
export async function updateAccount(
	token: string,
	change: { name?: string; image?: string },
) {
	const { response } = await send('/api/auth/update-user', {
		method: 'POST',
		token,
		body: change,
	})

	if (!response.ok)
		throw new ServerError("couldn't save that — try again", response.status)
}
