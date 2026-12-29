import { findInPantry } from '../pantry/foods'
import type { PantryLevel } from '../pantry/model'
import { fridgeUsuals } from '../pantry/shelves'
import { byShortness } from '../pantry/words'

export type Restock = {
	name: string
	brand: string | null
	// Why it's offered: how little is left, or nothing for a food most kitchens
	// have and this one doesn't.
	level: Exclude<PantryLevel, 'plenty'> | null
}

// What to offer a grocery list with little on it: food running out at home,
// then the usuals that aren't there.
export function toRestock(
	pantry: {
		name: string
		brand: string | null
		level: PantryLevel
		expired: boolean
	}[],
	limit = 4,
): Restock[] {
	const home = pantry.filter((item) => !item.expired)

	const short = byShortness(pantry).flatMap(({ name, brand, level }) =>
		level === 'plenty' ? [] : [{ name, brand, level }],
	)

	return [
		...short,
		...fridgeUsuals
			.filter((name) => !findInPantry(name, [...home, ...short]))
			.map((name) => ({ name, brand: null, level: null })),
	].slice(0, limit)
}
