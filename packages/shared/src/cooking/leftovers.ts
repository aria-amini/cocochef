import { amountOf } from '../recipes/ingredient-line'

// Measures far smaller than what a shop sells.
const spoonfuls = new Set(['tsp', 'tbsp', 'pinch', 'dash', 'clove', 'sprig'])

// Bought in the amount a recipe asks for, half a pound or two.
const measured = new Set(['g', 'kg', 'ml', 'l', 'oz', 'lb'])

// Whether a recipe's line most likely leaves some of the food behind: a
// spoonful or a garnish of parsley does, a whole bunch of cilantro doesn't.
// Only a first guess, for the cook to correct.
export function leavesSome(line: string) {
	const amount = amountOf(line)

	if (!amount)
		return /\b(?:garnish|serving|serve|sprinkling|handful|taste)\b/i.test(line)

	const { quantity, unit, rest } = amount

	if (spoonfuls.has(unit)) return true

	if (unit === 'cup') return quantity <= 1

	if (unit) return quantity < 1 && !measured.has(unit)

	// Half an onion, or a few leaves off the bunch.
	return (
		quantity < 1 ||
		/\b(?:sprigs?|leaves|stalks?|handfuls?)\b/i.test(rest.split(',')[0] ?? '')
	)
}

// Whether the cook bought more than a recipe needed: two bunches for its one.
export function boughtMore(bought: string, needed: string) {
	const has = amountOf(bought)
	const takes = amountOf(needed)

	return (
		!!has && !!takes && has.unit === takes.unit && has.quantity > takes.quantity
	)
}
