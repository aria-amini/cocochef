import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { authClient } from '@/lib/auth/client'
import { searchRecipes } from '@/lib/discover/server'

import { hasPicks, type MealPicks } from '../assistant/meal-parts'
import type { RecipeSort } from '../recipes/loved'

type Result = Awaited<ReturnType<typeof searchRecipes>>['results'][number]

// A link is anything that starts like one; everything else is a search.
export function asRecipeUrl(value: string) {
	if (/^https?:\/\/\S+$/i.test(value)) return value

	if (/^www\.\S+$/i.test(value)) return `https://${value}`

	return undefined
}

type Found = Awaited<ReturnType<typeof searchRecipes>>

type OnlineSearch = {
	results: Result[]
	// How many of every match each bubble would leave, when the server counted.
	counts?: Found['counts']
	loading: boolean
	failed: boolean
}

type Settled = Omit<OnlineSearch, 'loading'> & { asked?: string }

const noPicks: MealPicks = {}

// What was asked, and by whom, so results answer only the question that
// fetched them: what a search finds depends on who asks.
const askedOf = (
	viewer: string,
	query: string,
	sort: RecipeSort | undefined,
	picks: MealPicks,
	minutes: number | undefined,
) => JSON.stringify([viewer, sort ?? '', query, picks, minutes ?? 0])

// A question answered lately, kept in the query client (one per visit, and
// one per test), so a search come back to (back from a recipe, or retyped)
// shows its results at once while it is asked again.
const answerKey = (asked: string) => ['search-answer', asked] as const

// Searches cocochef's recipes for `query` once it settles, or sorted by `sort`,
// every rated recipe; `picks` (kept in state, so one object while unchanged)
// and `minutes` narrow every match on the server. Pass `undefined` to stay idle.
export function useOnlineRecipes(
	query: string | undefined,
	sort?: RecipeSort,
	picks: MealPicks = noPicks,
	minutes?: number,
): OnlineSearch {
	const viewer = authClient.useSession().data?.user.id ?? ''

	const asked =
		query === undefined
			? undefined
			: askedOf(viewer, query, sort, picks, minutes)

	const client = useQueryClient()

	const [settled, setSettled] = useState<Settled>({
		results: [],
		failed: false,
	})

	useEffect(() => {
		if (query === undefined) return

		let cancelled = false
		let timer: ReturnType<typeof setTimeout>

		// Sent only when something is picked.
		const asking = hasPicks(picks)
			? {
					picks: {
						cuisine: picks.cuisine && [...picks.cuisine],
						flavor: picks.flavor && [...picks.flavor],
						protein: picks.protein && [...picks.protein],
						form: picks.form && [...picks.form],
					},
				}
			: {}

		async function run(q: string) {
			try {
				const found = await searchRecipes({
					data: { q: q.slice(0, 80), sort, minutes, ...asking },
				})

				if (cancelled) return

				const done = {
					asked: askedOf(viewer, q, sort, picks, minutes),
					results: found.results,
					counts: found.counts,
					failed: false,
				}

				client.setQueryData(answerKey(done.asked), done)
				setSettled(done)
			} catch {
				if (!cancelled)
					setSettled({
						asked: askedOf(viewer, q, sort, picks, minutes),
						results: [],
						failed: true,
					})
			}
		}

		timer = setTimeout(() => void run(query), query ? 200 : 0)

		return () => {
			cancelled = true
			clearTimeout(timer)
		}
	}, [client, viewer, query, sort, picks, minutes])

	// Results belong to the question that fetched them; a new one starts empty.
	// The last counts stay while the next ones load, so bubbles don't flicker;
	// a failed search has none.
	// What answers the question now: this search's own, or the same question
	// answered before.
	const shown =
		asked === undefined
			? undefined
			: settled.asked === asked
				? settled
				: client.getQueryData<Settled>(answerKey(asked))

	return {
		results: shown ? shown.results : [],
		counts: shown?.counts ?? settled.counts,
		failed: shown?.failed ?? false,
		loading: query !== undefined && !shown,
	}
}
