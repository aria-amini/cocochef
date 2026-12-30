// Where a picked dinner is on its way to the table, said the same on every
// screen: food on the list to buy, all of it here, or on the stove.
export type Stage = {
	at: 'buy' | 'ready' | 'cooking'
	label: string
}

// What's left to buy is what the list has for it and what it needs that is
// neither listed nor home.
export function stageOf(toBuy: number, cooking: boolean): Stage {
	if (cooking) return { at: 'cooking', label: 'cooking' }

	return toBuy
		? { at: 'buy', label: `${toBuy} to buy` }
		: { at: 'ready', label: 'ready to cook' }
}
