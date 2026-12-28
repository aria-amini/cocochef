import { createFileRoute } from '@tanstack/react-router'

import { getAuth } from '@/lib/auth/config'
import { withForwardedOrigin } from '@/lib/auth/forwarded'

export const Route = createFileRoute('/api/auth/$')({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				return await getAuth().handler!(withForwardedOrigin(request))
			},
			POST: async ({ request }: { request: Request }) => {
				return await getAuth().handler!(withForwardedOrigin(request))
			},
		},
	},
})
