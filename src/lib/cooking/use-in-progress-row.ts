import { useState } from 'react'
import { toast } from 'sonner'

import { readinessOf } from '@/lib/recipes/use-readiness'
import { useRecipeShop } from '@/lib/recipes/use-recipe-shop'
import { undoToast } from '@/lib/utils/undo-toast'

import { useCookDone } from './use-cook-done'
import { type useInProgress, usePlanWrites } from './use-plans'

export type Planned = NonNullable<
	ReturnType<typeof useInProgress>['data']
>[number]

// In progress this long, a recipe is asked about rather than kept on.
const askAfter = 14 * 86_400_000

const day = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

// What's skipped, said short: one or two by name, more as a count.
function skippingLine(names: readonly string[]) {
	if (names.length > 2) return `skipping ${names.length} foods`

	return names.length ? `skipping ${names.join(' and ')}` : undefined
}

// A recipe being shopped for or still to cook: how far along its shop is,
// and what's next for it: cooked, or not happening.
export function useInProgressRow(planned: Planned) {
	const shop = useRecipeShop(planned.recipeId, planned.ingredients)
	const plans = usePlanWrites()
	const done = useCookDone(planned.recipeId, shop)
	const skips = new Set(planned.skipped)

	// The clock, read once: a day's drift doesn't matter here.
	const [now] = useState(() => Date.now())

	async function drop() {
		try {
			await plans.drop(planned.recipeId)
			undoToast(
				`removed ${planned.title}`,
				() =>
					void plans
						.restore(planned.recipeId, planned)
						.catch(() => toast.error("couldn't undo that — try again")),
				'in-progress',
			)
		} catch {
			toast.error("couldn't save that — try again")
		}
	}

	return {
		done,
		readiness: shop.known ? readinessOf(shop.rows, skips) : undefined,
		skipping: skippingLine(
			shop.rows.flatMap((row) => (skips.has(row.line) ? [row.name] : [])),
		),
		// When it was started, once that's long enough ago to ask about.
		askedSince:
			now - planned.plannedAt.getTime() > askAfter
				? day.format(planned.plannedAt).toLowerCase()
				: undefined,
		keep: () =>
			void plans
				.plan(planned.recipeId, planned.skipped)
				.catch(() => toast.error("couldn't save that — try again")),
		drop: () => void drop(),
	}
}
