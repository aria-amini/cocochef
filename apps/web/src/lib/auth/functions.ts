import { redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { getCurrentSession } from './session'

// Where to go once signed in: an address in this app, never another site's.
export const signInSearch = z.object({
	redirect: z
		.string()
		.regex(/^\/(?![/\\])/)
		.optional()
		.catch(undefined),
})

export async function redirectAuthenticatedUsers() {
	const session = await getCurrentSession()

	if (session) {
		throw redirect({ to: '/' })
	}
}

// For a page an account keeps, opened signed out: sign in, then back to it.
export function signInFirst(location: { href: string }) {
	return redirect({
		to: '/auth/login',
		search: location.href === '/' ? {} : { redirect: location.href },
	})
}
