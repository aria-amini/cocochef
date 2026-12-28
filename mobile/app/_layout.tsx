import '../global.css'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { focusManager, MutationCache, QueryClient } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { Alert, AppState } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { fromJSON, toJSON } from 'seroval'

import { ServerError } from '~/lib/server'
import { SessionProvider, useSession } from '~/lib/session'
import { color } from '~/lib/theme'
import { Toaster } from '~/shims/toast'

void SplashScreen.preventAutoHideAsync()

// What was last read is kept on the phone, so the app opens on it, with or
// without a signal, and reads again behind it.
const keepFor = 30 * 24 * 60 * 60 * 1000

const persister = createSyncStoragePersister({
	storage: localStorage,
	serialize: (kept) => JSON.stringify(toJSON(kept)),
	deserialize: (kept) => fromJSON(JSON.parse(kept)),
})

const makeQueryClient = () =>
	new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 30_000,
				// Kept as long as the copy on the phone is.
				gcTime: keepFor,
				retry: (failures, error) =>
					failures < 2 &&
					!(error instanceof ServerError && error.status >= 400),
			},
		},
		mutationCache: new MutationCache({
			onError: (error, _variables, _context, mutation) => {
				// Said where it happened.
				if (mutation.meta?.said) return

				// Signed out: the sign-in screen says so by itself.
				if (error instanceof ServerError && error.status === 401) return
				Alert.alert('that change was not saved', error.message)
			},
		}),
	})

export default function Root() {
	const [queries] = useState(makeQueryClient)

	// Back in the app, lists changed on the web since are read again.
	useEffect(() => {
		const watching = AppState.addEventListener('change', (state) =>
			focusManager.setFocused(state === 'active'),
		)

		return () => watching.remove()
	}, [])

	return (
		<GestureHandlerRootView style={{ flex: 1 }}>
			<PersistQueryClientProvider
				client={queries}
				persistOptions={{ persister, maxAge: keepFor }}
			>
				<SessionProvider>
					<StatusBar style="dark" />
					<Screens />
					<Toaster />
				</SessionProvider>
			</PersistQueryClientProvider>
		</GestureHandlerRootView>
	)
}

function Screens() {
	const { token } = useSession()
	const known = token !== undefined

	useEffect(() => {
		if (known) void SplashScreen.hideAsync()
	}, [known])

	if (!known) return null

	return (
		<Stack
			screenOptions={{
				headerStyle: { backgroundColor: color.background },
				headerTintColor: color.ink,
				headerShadowVisible: false,
				headerBackButtonDisplayMode: 'minimal',
				contentStyle: { backgroundColor: color.background },
			}}
		>
			<Stack.Protected guard={!!token}>
				<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
				<Stack.Screen name="food" options={{ title: 'all your food' }} />
				<Stack.Screen name="recipe/[id]" options={{ title: '' }} />
				<Stack.Screen name="settings" options={{ title: 'settings' }} />
				{/* Over everything, with its own way out: leaving can lose work. */}
				<Stack.Screen
					name="new"
					options={{ title: '', presentation: 'fullScreenModal' }}
				/>
				<Stack.Screen
					name="edit/[id]"
					options={{ title: '', presentation: 'fullScreenModal' }}
				/>
			</Stack.Protected>
			<Stack.Protected guard={!token}>
				<Stack.Screen name="sign-in" options={{ headerShown: false }} />
			</Stack.Protected>
		</Stack>
	)
}
