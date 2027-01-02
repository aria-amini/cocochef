const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' })

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

const dateAndYear = new Intl.DateTimeFormat('en', {
	month: 'short',
	day: 'numeric',
	year: 'numeric',
})

// "dec 28 mon", or with its year instead once that has passed.
const dayOf = (cookedAt: Date) =>
	cookedAt.getFullYear() === new Date().getFullYear()
		? { date: date.format(cookedAt), weekday: weekday.format(cookedAt) }
		: { date: dateAndYear.format(cookedAt), weekday: undefined }

// What was cooked, newest first, each with its day. A day is said once, however
// much was cooked on it.
export const mealLog = <Meal extends { cookedAt: Date }>(
	meals: readonly Meal[],
) =>
	meals.map((meal, at) => ({
		...meal,
		day: dayOf(meal.cookedAt),
		sameDay:
			meals[at - 1]?.cookedAt.toDateString() === meal.cookedAt.toDateString(),
	}))
