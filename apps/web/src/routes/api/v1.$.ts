import { createFileRoute } from '@tanstack/react-router'

import { getAccountId } from '@/lib/auth/session'
import { answerPhone } from '@/lib/phone/api.server'

// The phone app's API (src/lib/phone/api.server.ts). It answers only to a
// bearer token, never to a cookie: a browser sends cookies along with another
// site's request, but it can't be made to send a token.
async function handle({
	request,
	params,
}: {
	request: Request
	params: { _splat?: string | undefined }
}) {
	const accountId = request.headers.has('authorization')
		? await getAccountId()
		: null

	if (!accountId)
		return Response.json({ error: 'sign in first' }, { status: 401 })

	return answerPhone(request, params._splat ?? '')
}

export const Route = createFileRoute('/api/v1/$')({
	server: {
		handlers: { POST: handle },
	},
})
