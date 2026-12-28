import { createFileRoute } from '@tanstack/react-router'

import { withForwardedOrigin } from '@/lib/auth/forwarded'
import { answerAgent } from '@/lib/mcp/answer.server'

const handle = ({ request }: { request: Request }) =>
	answerAgent(withForwardedOrigin(request))

const noSession = () =>
	new Response(null, { status: 405, headers: { Allow: 'POST' } })

// Where agents such as Claude connect (src/lib/mcp).
export const Route = createFileRoute('/mcp')({
	server: {
		handlers: { POST: handle, GET: noSession, DELETE: noSession },
	},
})
