import { findInPantry } from './foods'

// Food this close to going off is worth cooking around.
const soonDays = 7

// The food to use before it goes off, soonest first.
export const foodToUseSoon = <
	Food extends { name: string; spoils: boolean; daysLeft: number },
>(
	foods: readonly Food[],
	limit = 4,
) =>
	foods
		.filter((food) => food.spoils && food.daysLeft <= soonDays)
		.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name))
		.slice(0, limit)

// How long there is to cook a recipe: until the first of its food goes off.
export function cookBy<
	Food extends Parameters<typeof findInPantry>[1][number] &
		Parameters<typeof foodToUseSoon>[0][number],
>(ingredients: readonly string[], foods: readonly Food[]) {
	const [first] = foodToUseSoon(
		ingredients.flatMap((line) => findInPantry(line, foods) ?? []),
		1,
	)

	return (
		first && {
			when:
				first.daysLeft <= 0
					? 'cook it today'
					: first.daysLeft === 1
						? 'cook it by tomorrow'
						: `cook it within ${first.daysLeft} days`,
			food: first.name,
		}
	)
}
