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
