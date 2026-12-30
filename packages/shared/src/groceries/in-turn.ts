// Every change to the list, from any page, reaches the server in the order made:
// a tick right after an add finds it there, and one made on home doesn't land
// after its untick in the shop.
let last: Promise<unknown> = Promise.resolve()

export function inTurn<T>(send: () => Promise<T>): Promise<T> {
	const sent = last.then(send)

	last = sent.catch(() => undefined)

	return sent
}

// Once every change so far has landed.
export const groceriesSettled = () => last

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
