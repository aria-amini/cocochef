import { createMiddleware } from '@tanstack/react-start'
import { useEffect } from 'react'

import { authClient } from './client'

// Bad wifi often neither answers nor fails, and every save waits on this.
const fetchOptions = { timeout: 10_000 }

let starting: Promise<void> | undefined

let hadCook = false

// Notes that this page was opened by someone with a session. Signing out loads it
// anew.
export function useNoteCook() {
	const session = authClient.useSession().data

	useEffect(() => {
		if (session) hadCook = true
	}, [session])
}

// With its status, which tells a change worth sending again from one refused.
const failed = (error: { message?: string | undefined; status: number }) =>
	Object.assign(new Error(error.message), { status: error.status })

async function start() {
	// Only asked when the page knows of no session: one may not have been read yet,
	// or have been made in another tab.
	const { data, error } = await authClient.getSession({ fetchOptions })

	if (error) throw failed(error)

	if (data) return

	// A cook whose session ran out with the page open isn't a visitor. What they
	// change waits for them to sign in again.
	if (hadCook) return

	const made = await authClient.signIn.anonymous({ fetchOptions })

	if (made.error) throw failed(made.error)
}

// Gives a visitor a kitchen of their own, kept by a guest session in this browser
// until they make an account. Two changes made at once share the one.
export function startGuest() {
	if (authClient.$store.atoms.session?.get()?.data) return Promise.resolve()

	starting ??= start().finally(() => {
		starting = undefined
	})

	return starting
}

// On every function that saves something, so a visitor is made a guest by the first
// thing they keep, and never by looking around.
export const keepsForCook = createMiddleware({ type: 'function' }).client(
	async ({ next }) => {
		// The phone's API runs these on the server, and always has a session.
		if (typeof window !== 'undefined') await startGuest()

		return next()
	},
)
