import { expect, test } from 'vite-plus/test'

import { beforeKept } from './before-kept'

test('takes back that a food is home without losing a count changed meanwhile', () => {
	// Two lemons as read here, six by the time they were kept.
	expect(
		beforeKept(
			{ level: 'low', quantity: 2 },
			{ level: 'plenty', quantity: 6 },
			false,
		),
	).toEqual({ level: 'plenty', quantity: 6 })

	// Said to be plenty, one that had run out goes back to none.
	expect(
		beforeKept(
			{ level: 'out', quantity: 0 },
			{ level: 'plenty', quantity: null },
			true,
		),
	).toEqual({ level: 'out', quantity: 0 })
})
