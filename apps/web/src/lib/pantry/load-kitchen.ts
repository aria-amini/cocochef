import { plansSettled } from '@cocochef/shared/cooking/use-plans'
import { unreachable } from '@cocochef/shared/groceries/change-queue'
import {
	groceriesSettled,
	groceryChanges,
	readGroceries,
} from '@cocochef/shared/groceries/in-turn'
import type { QueryClient } from '@tanstack/react-query'
import * as z from 'zod/mini'

import { signInFirst } from '@/lib/auth/functions'

import { listPantry } from './server'

// What the two kitchen routes need before their page. Every page loads every
// route's file, so what is imported here is in the app's first download: the
// page itself (kitchen-page.tsx) must not be.

// A kitchen page's place: the item whose details are open.
export const kitchenSearch = z.object({
	item: z.optional(z.string()),
})

export type KitchenSearch = z.infer<typeof kitchenSearch>

// The kitchen's two pages, each a tab: the grocery list, and what is on hand.
export type KitchenView = 'groceries' | 'pantry'

async function readKitchen() {
	const [pantry, groceries] = await Promise.all([listPantry(), readGroceries()])

	if (pantry && groceries) return { pantry, groceries }

	// Nobody is signed in. With changes still here to send, a cook's session ran
	// out; otherwise it's a visitor, whose kitchen is empty until they keep
	// something.
	return typeof window !== 'undefined' && groceryChanges.waitsForCook()
		? undefined
		: { pantry: [], groceries: [] }
}

// The kitchen as the page last showed it, however it was loaded. Only a page
// says so: on the server it would be another cook's.
let shown: Awaited<ReturnType<typeof readKitchen>>

export function rememberKitchen(kitchen: NonNullable<typeof shown>) {
	shown = kitchen
}

// Said as someone signs in: what's here may be the last cook's, whose session
// ran out, or a guest's, which their account has now.
export function forgetKitchen(client: QueryClient) {
	shown = undefined
	groceryChanges.leave()
	void client.invalidateQueries()
}

// What both pages read: what is in the kitchen, and the list of what it
// needs.
export async function loadKitchen({
	location,
}: {
	location: { href: string }
}) {
	// What was just changed on another page is in what's read.
	await Promise.all([groceriesSettled(), plansSettled()])

	try {
		const kitchen = await readKitchen()

		if (kitchen) return kitchen
	} catch (error) {
		// With no signal in the shop, the list stays up rather than an error.
		if (shown && error instanceof Error && unreachable(error)) return shown

		throw error
	}

	throw signInFirst(location)
}
