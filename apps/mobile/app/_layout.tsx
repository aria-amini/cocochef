import '../global.css'
import { groceryChanges } from '@cocochef/shared/groceries/in-turn'
import { useGroceryQueue } from '@cocochef/shared/groceries/use-grocery-queue'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import {
	defaultShouldDehydrateQuery,
	focusManager,
	MutationCache,
	QueryClient,
} from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { Alert, AppState } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { fromJSON, toJSON } from 'seroval'

import { fonts } from '~/lib/fonts'
import { ServerError, serverUrl } from '~/lib/server'
import { SessionProvider, useSession } from '~/lib/session'
import { color } from '~/lib/theme'
import { clearToast, Toaster } from '~/shims/toast'

void SplashScreen.preventAutoHideAsync()

// What was last read is kept on the phone, so the app opens on it, with or
// without a signal, and reads again behind it.
const keepFor = 30 * 24 * 60 * 60 * 1000

// The copy on the phone. Forgotten, it stays gone: the last write waits a
// second, and would otherwise land after.
function makeCopy() {
	let forgotten = false

	const persister = createSyncStoragePersister({
		storage: {
			getItem: (key) => localStorage.getItem(key),
			setItem: (key, value) => {
				if (!forgotten) localStorage.setItem(key, value)
			},
			removeItem: (key) => localStorage.removeItem(key),
		},
		serialize: (kept) => JSON.stringify(toJSON(kept)),
		deserialize: (kept) => fromJSON(JSON.parse(kept)),
	})

	return {
		persister,
		forget: () => {
			forgotten = true
			void persister.removeClient()
		},
	}
}

const makeQueryClient = () =>
	new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 30_000,
				// Kept while the app is open, so the copy on the phone has it all.
				gcTime: Number.POSITIVE_INFINITY,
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

// What one cook has read, here and on the phone.
const openKitchen = () => ({ queries: makeQueryClient(), copy: makeCopy() })

export default function Root() {
	const [{ queries, copy }, setKitchen] = useState(openKitchen)

	// The next cook to sign in here must not see this one's kitchen. They get
	// their own, so a change still on its way can't write into it.
	const startOver = () => {
		clearToast()
		copy.forget()
		groceryChanges.forget()
		setKitchen(openKitchen())
	}

	// Back in the app, lists changed on the web since are read again.
	useEffect(() => {
		const watching = AppState.addEventListener('change', (state) => {
			focusManager.setFocused(state === 'active')

			if (state === 'active') groceryChanges.retry()
		})

		return () => watching.remove()
	}, [])

	return (
		<GestureHandlerRootView style={{ flex: 1 }}>
			<PersistQueryClientProvider
				client={queries}
				persistOptions={{
					persister: copy.persister,
					maxAge: keepFor,
					// Another server's kitchen is not this one's.
					buster: serverUrl,
					dehydrateOptions: {
						shouldDehydrateQuery: (query) =>
							query.meta?.kept !== false && defaultShouldDehydrateQuery(query),
					},
				}}
			>
				<SessionProvider onSignedOut={startOver}>
					<StatusBar style="light" />
					<Screens />
					<Toaster />
				</SessionProvider>
			</PersistQueryClientProvider>
		</GestureHandlerRootView>
	)
}

// Something being written is on paper, top to bottom.
const paper = {
	headerStyle: { backgroundColor: color.background },
	headerTintColor: color.ink,
}

function Screens() {
	const { token } = useSession()
	const [fontsIn, fontsFailed] = useFonts(fonts)
	// Without them, the phone's own font will do.
	const known = token !== undefined && (fontsIn || !!fontsFailed)

	useGroceryQueue()

	useEffect(() => {
		if (known) void SplashScreen.hideAsync()
	}, [known])

	if (!known) return null

	return (
		<Stack
			screenOptions={{
				headerStyle: { backgroundColor: color.frame },
				headerTintColor: color.frameInk,
				headerTitleStyle: { fontFamily: 'Figtree_700Bold' },
				headerShadowVisible: false,
				headerBackButtonDisplayMode: 'minimal',
				contentStyle: { backgroundColor: color.background },
			}}
		>
			<Stack.Protected guard={!!token}>
				<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
				<Stack.Screen name="search" options={{ title: 'find a recipe' }} />
				<Stack.Screen name="food" options={{ title: 'all your food' }} />
				<Stack.Screen name="recipe/[id]" options={{ headerShown: false }} />
				<Stack.Screen name="settings" options={{ title: 'settings' }} />
				{/* Over everything, with its own way out: leaving can lose work. */}
				<Stack.Screen
					name="new"
					options={{ ...paper, title: '', presentation: 'fullScreenModal' }}
				/>
				<Stack.Screen
					name="edit/[id]"
					options={{ ...paper, title: '', presentation: 'fullScreenModal' }}
				/>
			</Stack.Protected>
			<Stack.Protected guard={!token}>
				<Stack.Screen name="sign-in" options={{ headerShown: false }} />
			</Stack.Protected>
		</Stack>
	)
}
