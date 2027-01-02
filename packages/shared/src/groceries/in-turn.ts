import { toast } from 'sonner'

import { listGroceries } from '@/lib/groceries/server'

import { createChangeQueue } from './change-queue'
import { markRead, parseChange, sendChange } from './changes'

// Every change to the list, from any page, reaches the server in the order made:
// a tick right after an add finds it there, and one made on home doesn't land
// after its untick in the shop.
export const groceryChanges = createChangeQueue({
	name: 'cocochef-grocery-change-1',
	send: sendChange,
	parse: parseChange,
	store: () => localStorage,
	onRefused: () => toast.error("couldn't update the list — try again"),
})

export const inTurn = groceryChanges.inTurn

// Once every change so far has landed, or is waiting for a signal.
export const groceriesSettled = groceryChanges.settled

// The list for useGroceryList, marked with the changes it has.
export async function readGroceries() {
	const landings = groceryChanges.landings()
	const read = await listGroceries()

	if (!read) return read

	const items = [...read]

	markRead(items, landings)

	return items
}

// The pages open now that read the kitchen with their route, which a query
// marked stale doesn't reach.
const open = new Set<() => Promise<void>>()

export function whenKitchenChanges(reread: () => Promise<void>) {
	open.add(reread)

	return () => {
		open.delete(reread)
	}
}

// Said by a change made from another page, such as an undo tapped after leaving it.
export const kitchenChanged = () => open.forEach((reread) => void reread())
