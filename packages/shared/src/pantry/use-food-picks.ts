import { useState } from 'react'

import type { homeNow } from '@/lib/home/server'

import type { PantryCategory } from './model'
import { foodToUseSoon } from './use-soon'
import { daysWord } from './words'

export type KitchenFood = Awaited<ReturnType<typeof homeNow>>['foods'][number]

// What a dinner is built on, and in what order it comes to mind. The rest, such
// as spices and sauces, goes with any of them.
const mains: readonly PantryCategory[] = [
	'meat',
	'vegetables',
	'dairy',
	'grains',
	'cans',
	'frozen',
]

// The kitchen's food to cook around: what won't keep, soonest first, apart from
// the rest.
export function foodsToCook(foods: readonly KitchenFood[]) {
	const soon = foodToUseSoon(foods)

	return {
		soon,
		rest: mains.flatMap((category) =>
			foods.filter(
				(food) => food.category === category && !soon.includes(food),
			),
		),
	}
}

// The food at home to pick from, what won't keep first, folded up until the
// rest is asked for.
export function useFoodPicks(
	foods: readonly KitchenFood[],
	picked: readonly string[],
) {
	const { soon, rest } = foodsToCook(foods)
	const [open, setOpen] = useState(!foods.length)
	// Folded up, the foods picked lead. They hold still while more are picked.
	const [leading, setLeading] = useState(picked)
	const leads = (food: KitchenFood) => leading.includes(food.name)
	const known = [...soon, ...rest]

	const inOrder = [
		...known,
		// A spice isn't offered, but one put in by name shows.
		...foods.filter(
			(food) => picked.includes(food.name) && !known.includes(food),
		),
	]

	return {
		all: [...inOrder.filter(leads), ...inOrder.filter((food) => !leads(food))],
		// How long it has, when that isn't long.
		daysOf: (food: KitchenFood) =>
			soon.includes(food) ? daysWord(food.daysLeft) : undefined,
		open,
		toggle: () => {
			setLeading(picked)
			setOpen(!open)
		},
	}
}
