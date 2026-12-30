// Where a picked dinner is on its way to the table, said the same on every
// screen: food on the list to buy, all of it here, or on the stove.
export type Stage = {
	at: 'buy' | 'ready' | 'cooking'
	label: string
}

// The list alone says what's left to buy: a food ticked or taken off it is one
// the cook has, or is doing without.
export function stageOf(waiting: number, cooking: boolean): Stage {
	if (cooking) return { at: 'cooking', label: 'cooking' }

	return waiting
		? { at: 'buy', label: `${waiting} to buy` }
		: { at: 'ready', label: 'ready to cook' }
}
