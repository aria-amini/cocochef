import { useEffect, useRef } from 'react'

import type { dinnerRows, popularRecipes } from '@/lib/discover/server'

import { foodsToCook, type KitchenFood } from '../pantry/use-food-picks'
import { stockFood } from '../pantry/use-kitchen'
import { cuisinesIn } from './areas'
import { asDish, cravings, type Dish } from './ideas'
import {
	useDinnerRows,
	useDinnersUsing,
	useMoreDinners,
} from './use-dinner-rows'
import type { FinderFilters } from './use-finder'
import { usePopular } from './use-popular'

// A search to open: its words, and what narrows it.
export type Search = { words: string; filters: FinderFilters }

const searchFor = (filters: Partial<FinderFilters>, words = ''): Search => ({
	words,
	filters: { picks: {}, ...filters },
})

export type Reason = 'popular' | 'quick' | 'country' | 'uses'

// What the cook picked, and how far down they are.
export type DinnerPicks = {
	reason: Reason | undefined
	// A country's food, or an area's.
	country: string | undefined
	// The foods to use up.
	foods: readonly string[] | undefined
	shown: number
}

// Even rows on a phone and wide. As many again come as the end is scrolled to.
const dinnersShown = 12

export const noDinnerPicks: DinnerPicks = {
	reason: undefined,
	country: undefined,
	foods: undefined,
	shown: dinnersShown,
}

// More than this at once and no dinner takes them.
const foodsAtMost = 3

// Dinners to choose between, a few at a time, by why: what others are making,
// the time there is, a country's food, or the food to use up.
export function useDinnerPicks({
	read,
	popular,
	foods,
	started,
	picks,
	onPicks,
	refresh,
}: {
	// The lists, when the page has read them already.
	read?: Awaited<ReturnType<typeof dinnerRows>> | undefined
	popular?: Awaited<ReturnType<typeof popularRecipes>> | undefined
	// What the kitchen has.
	foods: readonly KitchenFood[]
	// Already shown as tonight's.
	started: readonly string[]
	// Kept by the page, so the way back finds them as they were.
	picks: DinnerPicks
	onPicks: (picks: DinnerPicks) => void
	// Reads the kitchen again, once food is added to it.
	refresh: () => Promise<void>
}) {
	const { data: rows, isPending } = useDinnerRows(true, read)
	const { reason: picked, foods: chosen, shown } = picks
	const pick = (next: Partial<DinnerPicks>) => onPicks({ ...picks, ...next })
	const morePopular = useMoreDinners('popular')
	const moreQuick = useMoreDinners('quick')
	const { counts, results } = usePopular(popular)
	const cuisines = counts?.cuisines ?? []
	const countries = cravings(cuisines, results ?? [])
	const country = picks.country ?? countries[0]?.part.name

	const fresh = <Each extends { recipeId: string }>(
		dishes: readonly Each[],
	) => [
		...new Map(
			dishes.flatMap((dish) =>
				started.includes(dish.recipeId) ? [] : [[dish.recipeId, dish] as const],
			),
		).values(),
	]

	const onlyOthers =
		!isPending &&
		!fresh(rows?.popular ?? []).length &&
		!fresh(rows?.quick ?? []).length

	const fromCountry = useMoreDinners(
		'country',
		picked === 'country' || onlyOthers ? country : undefined,
	)

	const { soon, rest } = foodsToCook(foods)

	// The one that won't keep, until the cook says.
	const first = rows?.uses?.food ?? (soon[0] ?? rest[0])?.name

	const usingUp = (chosen ?? (first ? [first] : [])).filter((name) =>
		foods.some((food) => food.name === name),
	)

	const latest = useRef({ usingUp, pick })

	useEffect(() => {
		latest.current = { usingUp, pick }
	})

	const using = useDinnersUsing(usingUp, picked === 'uses' || onlyOthers)

	// Read with the page, for the food it starts on.
	const usingFirst =
		rows?.uses && usingUp.length === 1 && usingUp[0] === rows.uses.food
			? rows.uses.dishes.map((dish) => ({ ...dish, uses: usingUp }))
			: undefined

	// While others are read, only the last ones that use a food still picked.
	const usable =
		(using.isPlaceholderData ? undefined : using.data) ??
		usingFirst ??
		using.data?.flatMap((dish) => {
			const uses = dish.uses.filter((food) => usingUp.includes(food))

			return uses.length ? [{ ...dish, uses }] : []
		})

	const takers = usable && fresh(usable)

	// Whether there are more to read, or to try again.
	const goesOn = ({ data, isError, hasNextPage }: typeof morePopular) =>
		isError || !data || hasNextPage

	const lots = ({ data }: typeof morePopular) =>
		data?.pages.flatMap(({ dishes }) => dishes) ?? []

	const reasons: {
		name: Reason
		words: string
		dishes: Dish[]
		// Where the ones past these come from, if there are any.
		more?: typeof morePopular
		// The search that finds all of them.
		all: Search | undefined
	}[] = [
		{
			name: 'popular' as const,
			words: 'popular',
			dishes: fresh([...(rows?.popular ?? []), ...lots(morePopular)]).map(
				asDish,
			),
			more: morePopular,
			all: searchFor({ sort: 'rising' }),
		},
		{
			name: 'quick' as const,
			words: 'quick',
			dishes: fresh([...(rows?.quick ?? []), ...lots(moreQuick)]).map(asDish),
			more: moreQuick,
			all: searchFor({
				types: ['entree'],
				efforts: ['30 minutes'],
				sort: 'loved',
			}),
		},
		{
			name: 'country' as const,
			words: 'country',
			dishes: fresh(lots(fromCountry)).map(asDish),
			more: fromCountry,
			all: country
				? searchFor({ picks: { cuisine: cuisinesIn(country) } })
				: undefined,
		},
		{
			name: 'uses' as const,
			words: 'use up',
			dishes: usingUp.length
				? (takers ?? []).map((dish) => ({
						...asDish(dish),
						// Which of them it takes, when that isn't all.
						detail:
							dish.uses.length < usingUp.length
								? `uses ${dish.uses.join(', ')}`
								: asDish(dish).detail,
					}))
				: [],
			all: usingUp.length ? searchFor({}, usingUp.join(' ')) : undefined,
		},
	].filter(
		({ name, dishes, more }) =>
			name === 'uses' ||
			(name === 'country'
				? countries.length > 0
				: dishes.length > 0 ||
					// All of its first ones are started, but not all of them.
					(!!rows?.[name].length && !!more && goesOn(more))),
	)

	const reason = reasons.find(({ name }) => name === picked) ?? reasons[0]
	const more = reason?.more
	const unread = !!more && !more.isError && goesOn(more)
	const forFood = reason?.name === 'uses' && usingUp.length > 0

	const showMore = () => {
		const dishes = reason?.dishes.length ?? 0

		if (shown < dishes) pick({ shown: shown + dinnersShown })

		if (unread && !more.isFetching && shown + dinnersShown > dishes)
			void more.fetchNextPage()
	}

	const note = !usingUp.length
		? foods.length
			? 'tap the food you want to use up'
			: 'add food you have to see what it could make'
		: takers?.length === 0
			? `no dinners with ${usingUp.join(' or ')}`
			: usingUp.length > 1 &&
				  takers?.every((dish) => dish.uses.length < usingUp.length)
				? 'nothing takes all of those, but these come close'
				: undefined

	const addFood = async (text: string) => {
		const name = await stockFood(text, refresh)
		// As picked by now, not as it was before the food was saved.
		const now = latest.current

		if (name && !now.usingUp.includes(name) && now.usingUp.length < foodsAtMost)
			now.pick({ foods: [...now.usingUp, name] })
	}

	// Whether the end of the list, in sight, should ask for more of it.
	const goingOn = (reason && shown < reason.dishes.length) || unread

	return {
		isPending,
		title: started.length ? 'make something else' : 'what to make',
		reasons: reasons.map(({ name, words }) => ({ name, words })),
		reason: reason?.name,
		setReason: (name: Reason) => pick({ reason: name, shown: dinnersShown }),
		all: reason?.all,
		dishes: reason?.dishes.slice(0, shown) ?? [],
		// How many more lots were read, each of which may add none to those.
		lotsRead: more?.data?.pages.length ?? 0,
		// The first of them are on their way.
		loading:
			!reason?.dishes.length &&
			(forFood
				? using.isLoading || using.isPlaceholderData
				: !!more?.isLoading),
		showMore: goingOn ? showMore : undefined,
		// What couldn't be read, and the way to try again.
		failed: goingOn
			? undefined
			: more?.isError
				? {
						says: "couldn't load more dinners.",
						retry: () => void more.fetchNextPage(),
					}
				: forFood && using.isError && !takers
					? {
							says: `couldn't load dinners with ${usingUp.join(' or ')}.`,
							retry: () => void using.refetch(),
						}
					: undefined,
		country: {
			cravings: countries,
			cuisines,
			picked: country,
			pickedPhoto:
				reason?.name === 'country' ? reason.dishes[0]?.imageUrl : undefined,
			onPick: (name: string) => pick({ country: name, shown: dinnersShown }),
		},
		food: {
			foods,
			picked: usingUp,
			most: foodsAtMost,
			note: usingUp.length && using.isPlaceholderData ? undefined : note,
			onPick: (food: string) =>
				pick({
					foods: usingUp.includes(food)
						? usingUp.filter((other) => other !== food)
						: [...usingUp, food],
				}),
			onAdd: (text: string) => void addFood(text),
		},
	}
}
