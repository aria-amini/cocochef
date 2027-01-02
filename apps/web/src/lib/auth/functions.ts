import { redirect } from '@tanstack/react-router'
import * as z from 'zod/mini'

import { ifValid } from '@/lib/utils/search'

import { getCurrentSession } from './session'

// Where to go once signed in: an address in this app, never another site's.
export const signInSearch = z.object({
	redirect: ifValid(z.string().check(z.regex(/^\/(?![/\\])/))),
})

export async function redirectAuthenticatedUsers() {
	const session = await getCurrentSession()

	// A guest signs in or up from here, and what they made comes along.
	if (session && !session.user.isAnonymous) {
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
