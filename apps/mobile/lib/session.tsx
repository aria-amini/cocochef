import { useQueryClient } from '@tanstack/react-query'
import * as SecureStore from 'expo-secure-store'
import {
	createContext,
	use,
	useCallback,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from 'react'

import { signInWithBrowser, signOutToken } from '~/lib/auth'
import { holdToken } from '~/lib/token'

const tokenKey = 'session-token'

type Session = {
	// Undefined until the phone has been asked for it.
	token: string | null | undefined
	// Hands over the code to show while the browser is open.
	signIn: (onCode: (code: string) => void) => Promise<void>
	signOut: () => Promise<void>
	// The server no longer knows this token.
	expire: () => void
}

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
	const queries = useQueryClient()
	const [token, setToken] = useState<string | null>()

	useEffect(() => {
		SecureStore.getItemAsync(tokenKey).then(setToken, () => setToken(null))
	}, [])

	const expire = useCallback(() => {
		setToken(null)
		// The next cook to sign in here must not see this one's kitchen.
		queries.clear()
		void SecureStore.deleteItemAsync(tokenKey).catch(() => undefined)
	}, [queries])

	// Before the screens under this draw, so their first reads carry it.
	holdToken(token ?? null, expire)

	const session = useMemo<Session>(
		() => ({
			token,
			signIn: async (onCode) => {
				const next = await signInWithBrowser(onCode)

				// Closed without an answer: still signed out.
				if (!next) return

				await SecureStore.setItemAsync(tokenKey, next)
				setToken(next)
			},
			signOut: async () => {
				if (token) await signOutToken(token).catch(() => undefined)
				expire()
			},
			expire,
		}),
		[token, expire],
	)

	return <SessionContext value={session}>{children}</SessionContext>
}

export function useSession() {
	const session = use(SessionContext)

	if (!session) throw new Error('useSession needs a SessionProvider')

	return session
}
