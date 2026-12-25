// Dev-only init: the --import flag used in prod (see package.json "start")
// is incompatible with the vp bin shim, so in dev the SDK loads through the
// SSR module graph instead. Deep auto-instrumentation (pg, etc.) only works
// via the prod path.
if (import.meta.env.DEV) {
	// @ts-expect-error side-effect-only .mjs outside the TS project
	await import('../instrument.server.mjs')
}

import { wrapFetchWithSentry } from '@sentry/tanstackstart-react'
import {
	createStartHandler,
	defaultStreamHandler,
} from '@tanstack/react-start/server'
import { createServerEntry } from '@tanstack/react-start/server-entry'

const startHandler = createStartHandler(defaultStreamHandler)

// Works around https://github.com/TanStack/router/issues/8521. When a visitor
// leaves before their response is ready, Start logs `Error: aborted`
// (ECONNRESET) as an unhandled 500, which buries real errors in the deploy
// logs. Only that disconnect is dropped here; every other error is rethrown.
// It calls Start's handler itself because the default entry's fetch logs the
// error before it can be caught. Go back to that fetch once the issue is fixed.
async function handleRequest(request: Request) {
	try {
		return await startHandler(request)
	} catch (error) {
		// Start throws the abort reason itself, so an error that merely happens
		// around a disconnect is not a match.
		if (request.signal.aborted && error === request.signal.reason)
			return new Response(null, { status: 499 })

		throw error
	}
}

export default createServerEntry(wrapFetchWithSentry({ fetch: handleRequest }))
