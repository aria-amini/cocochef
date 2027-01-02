import { expect, test } from 'vite-plus/test'

import { mealLog } from './meal-log'

const thisYear = new Date().getFullYear()

test('says a day once, and its year once that has passed', () => {
	const log = mealLog([
		{ id: 'a', cookedAt: new Date(thisYear, 0, 2, 19) },
		{ id: 'b', cookedAt: new Date(thisYear, 0, 2, 12) },
		{ id: 'c', cookedAt: new Date(2020, 11, 28, 18) },
	])

	expect(log.map(({ sameDay }) => sameDay)).toEqual([false, true, false])
	expect(log[0]?.day.date).toBe('Jan 2')
	expect(log[2]?.day).toEqual({ date: 'Dec 28, 2020', weekday: undefined })
})
