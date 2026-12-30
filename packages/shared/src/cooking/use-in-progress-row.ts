import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { readinessOf } from '../recipes/use-readiness'
import { useRecipeShop } from '../recipes/use-recipe-shop'
import { undoToast } from '../utils/undo-toast'
import { stageOf } from './stage'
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

	// Asked twice, it's removed once: the second time would find no groceries to
	// hand back, and undo would lose them.
	const dropping = useRef(false)

	async function drop() {
		if (dropping.current) return
		dropping.current = true

		try {
			const groceries = await plans.remove(planned.recipeId)
			const off = groceries?.lines.length

			undoToast(
				off
					? `removed ${planned.title} and its groceries`
					: `removed ${planned.title}`,
				() =>
					void plans
						.putBack(
							planned.recipeId,
							{ skipped: planned.skipped, plannedAt: planned.plannedAt },
							groceries,
						)
						.catch(() => toast.error("couldn't undo that — try again")),
				'in-progress',
			)
		} catch {
			toast.error("couldn't save that — try again")
		} finally {
			dropping.current = false
		}
	}

	// Off the stove, and still in progress.
	async function stop() {
		try {
			await plans.stop(planned.recipeId)
		} catch {
			toast.error("couldn't save that — try again")
		}
	}

	return {
		shop,
		done,
		readiness: shop.known ? readinessOf(shop.rows, skips) : undefined,
		stage: shop.known ? stageOf(shop.rows, skips, planned.cooking) : undefined,
		skipping: skippingLine(
			shop.rows.flatMap((row) =>
				// Home after all, it goes in.
				skips.has(row.line) && !row.home ? [row.name] : [],
			),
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
		drop,
		stop,
	}
}
