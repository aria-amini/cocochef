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
