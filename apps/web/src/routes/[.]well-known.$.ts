import { createFileRoute } from '@tanstack/react-router'

import { getAuth } from '@/lib/auth/config'
import { withForwardedOrigin } from '@/lib/auth/forwarded'

// How an agent given only /mcp learns where to sign in. Better Auth answers,
// with addresses on the host it is told, which behind a proxy is upstream's.
async function answer(request: Request) {
	const seen = withForwardedOrigin(request)
	const headers = new Headers(seen.headers)
	headers.set('host', new URL(seen.url).host)

	const response = await getAuth().handler(new Request(seen.url, { headers }))
	const { pathname } = new URL(seen.url)

	if (
		!response.ok ||
		!pathname.startsWith('/.well-known/oauth-protected-resource')
	)
		return response

	// Without a name here, an agent makes one up from the address.
	return Response.json({
		...(await response.json()),
		resource_name: 'cocochef',
	})
}

export const Route = createFileRoute('/.well-known/$')({
	server: {
		handlers: {
			GET: ({ request }: { request: Request }) => answer(request),
		},
	},
})
