import * as SecureStore from 'expo-secure-store'
import {
	createContext,
	use,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from 'react'

import { signInWithBrowser, signOutToken } from '~/lib/auth'
import { expireToken, holdToken } from '~/lib/token'

const tokenKey = 'session-token'

type Session = {
	// Undefined until the phone has been asked for it.
	token: string | null | undefined
	// Hands over the code to show while the browser is open.
	signIn: (onCode: (code: string) => void) => Promise<void>
	signOut: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({
	onSignedOut,
	children,
}: {
	onSignedOut: () => void
	children: ReactNode
}) {
	const [token, setToken] = useState<string | null>()

	useEffect(() => {
		SecureStore.getItemAsync(tokenKey).then(setToken, () => setToken(null))
	}, [])

	// Before the screens under this draw, so their first reads carry it.
	holdToken(token ?? null, () => {
		setToken(null)
		onSignedOut()
		void SecureStore.deleteItemAsync(tokenKey).catch(() => undefined)
	})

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
				if (!token) return
				await signOutToken(token).catch(() => undefined)
				expireToken(token)
			},
		}),
		[token],
	)

	return <SessionContext value={session}>{children}</SessionContext>
}

export function useSession() {
	const session = use(SessionContext)

	if (!session) throw new Error('useSession needs a SessionProvider')

	return session
}
