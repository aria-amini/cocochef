// What the app's screens read. Changes are made by the hooks shared with the
// website (packages/shared), which say what to read again by these same keys.
import { readGroceries } from '@cocochef/shared/groceries/in-turn'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createElement, useState } from 'react'
import { RefreshControl } from 'react-native'

import { getCurrentSession } from '@/lib/auth/session'
import { listPantry } from '@/lib/pantry/server'
import { getRecipe, listShelf } from '@/lib/recipes/server'

export type Recipe = NonNullable<Awaited<ReturnType<typeof getRecipe>>>

export type Shelf = Awaited<ReturnType<typeof listShelf>>

// Who is signed in, for their name and photo.
export const useAccount = () =>
	useQuery({
		queryKey: ['account'],
		queryFn: async () => (await getCurrentSession())?.user ?? null,
	})

export const useShelf = () =>
	useQuery({ queryKey: ['shelf'], queryFn: () => listShelf() })

export const useRecipe = (id: string) =>
	useQuery({
		queryKey: ['recipe', id],
		queryFn: () => getRecipe({ data: { id } }),
	})

export const useGroceries = () =>
	useQuery({
		queryKey: ['groceries', 'list'],
		queryFn: async () => (await readGroceries()) ?? [],
		// Each read is its own list, which says which changes it has.
		structuralSharing: false,
	})

export const usePantryList = () =>
	useQuery({
		queryKey: ['pantry', 'list'],
		queryFn: async () => (await listPantry()) ?? [],
	})

// The list's lines still to buy, for what the pantry says is on it.
export const useWaiting = () =>
	useGroceries().data?.filter((item) => !item.checkedAt) ?? []

type Part =
	| 'account'
	| 'cooking'
	| 'dinner-rows'
	| 'groceries'
	| 'pantry'
	| 'plans'
	| 'popular-recipes'
	| 'recipe'
	| 'shelf'

// Reads parts of the kitchen again, done once they're on screen.
export function useRefresh(...parts: Part[]) {
	const queries = useQueryClient()

	return async () => {
		await Promise.all(
			parts.map((part) => queries.invalidateQueries({ queryKey: [part] })),
		)

		// Home's dinners go by what's in the kitchen. Nothing waits on them.
		if (parts.includes('pantry') && !parts.includes('dinner-rows'))
			void queries.invalidateQueries({ queryKey: ['dinner-rows'], exact: true })
	}
}

// Pulled down, a screen reads again. Its spinner is the pull's own, so a read
// behind the screen never shows it.
export function usePull(refresh: () => Promise<unknown>) {
	const [pulling, setPulling] = useState(false)

	return createElement(RefreshControl, {
		refreshing: pulling,
		onRefresh: () => {
			setPulling(true)
			void refresh().finally(() => setPulling(false))
		},
	})
}
