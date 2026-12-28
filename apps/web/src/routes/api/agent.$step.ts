import { createFileRoute } from '@tanstack/react-router'

// Better Auth sends the browser here with the agent's request signed in the
// address. The router would rewrite that address and break the signature, so
// it goes on to the page whole, as one value.
export const Route = createFileRoute('/api/agent/$step')({
	server: {
		handlers: {
			GET: ({
				request,
				params,
			}: {
				request: Request
				params: { step: string }
			}) => {
				if (params.step !== 'sign-in' && params.step !== 'approve')
					return new Response(null, { status: 404 })

				const query = new URLSearchParams({
					[params.step === 'approve' ? 'request' : 'start']: new URL(
						request.url,
					).search.slice(1),
				})

				return new Response(null, {
					status: 302,
					headers: { Location: `/settings/agent?${query}` },
				})
			},
		},
	},
})
