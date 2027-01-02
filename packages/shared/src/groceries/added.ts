// What the nav's badge counts, asked again whenever the list changes.
export const groceryCountKey = ['grocery-count'] as const

// Foods just put on the list from somewhere else, such as a recipe: the
// groceries tab says so for a moment, so the cook sees where they went.
let added: { count: number; at: number } | undefined

const addedListeners = new Set<() => void>()

export function subscribeAdded(listener: () => void) {
	addedListeners.add(listener)

	return () => {
		addedListeners.delete(listener)
	}
}

export function showAdded(count: number) {
	const at = Date.now()

	added = { count, at }
	addedListeners.forEach((listener) => listener())

	setTimeout(() => {
		if (added?.at !== at) return

		added = undefined
		addedListeners.forEach((listener) => listener())
	}, 1800)
}

export const readAdded = () => added

// What clearing the ticked lines did, for its toast.
export const clearedWords = (put: number) =>
	put
		? `put ${put} ${put === 1 ? 'food' : 'foods'} in your pantry`
		: 'cleared your list'

// What was changed with no signal, kept on this device until there is one.
export const unsentWords = (unsent: number) =>
	`no signal: ${unsent} ${unsent === 1 ? 'change' : 'changes'} waiting to send`
