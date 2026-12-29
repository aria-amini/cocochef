import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import { cravings } from '@cocochef/shared/discover/ideas'
import { useDinnerRows } from '@cocochef/shared/discover/use-dinner-rows'
import { usePopular } from '@cocochef/shared/discover/use-popular'
import { useNextGrocery } from '@cocochef/shared/groceries/use-next-grocery'
import {
	createFileRoute,
	useNavigate,
	useRouterState,
} from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'

import { AskAgent } from '@/components/ask-agent'
import { ChoiceChips } from '@/components/choice-chips'
import {
	asDish,
	DinnerGrid,
	DinnersPending,
	type Dish,
} from '@/components/dinner-grid'
import { Cravings } from '@/components/feeling'
import { type Browse, FinderPage } from '@/components/finder-page'
import { GroceryGlance } from '@/components/grocery-glance'
import { InProgress } from '@/components/in-progress'
import { MoreButton, MoreLink, PageSection } from '@/components/page-section'
import { CookingUpNext, RecipeUpNext } from '@/components/up-next'
import { signInFirst } from '@/lib/auth/functions'
import { dinnerRows, popularRecipes } from '@/lib/discover/server'
import { homeNow } from '@/lib/home/server'
import { useKeptMatch } from '@/lib/kept-match'
import { entryMemory, useEntryState } from '@/lib/use-entry-state'
import { cn } from '@/lib/utils/ui'

// The words a search was asked for with. Digits come off the address as a number;
// anything else was never a search.
const askedFor = z
	.union([z.string(), z.number().transform(String)])
	.transform((words) => words.slice(0, 200))
	.optional()
	.catch(undefined)

export const Route = createFileRoute('/_app/')({
	// The cat and the account sit by the search box: no bar to say it twice.
	staticData: { header: 'none', ownSearch: true },
	// A search asked for elsewhere ("back to results", "find a recipe") lands
	// here holding its words.
	validateSearch: z.object({
		q: askedFor,
	}),
	// On a first load the dinners home offers come with the page, drawn by the
	// server, and the list its search opens on. In the app, home opens without
	// waiting for them.
	loader: async ({ location }) => {
		const first = typeof window === 'undefined'

		// Only a head start: if one fails, the page asks for it again.
		const [now, popular, rows] = await Promise.all([
			homeNow(),
			first ? popularRecipes().catch(() => undefined) : undefined,
			first ? dinnerRows().catch(() => undefined) : undefined,
		])

		if (!now.signedIn) throw signInFirst(location)

		return { now, popular, rows }
	},
	component: Home,
})

// Home as asked for: its place in the tab's history, its address, and the tap on
// its name or tab that asked. It is read off the address, not the page's data,
// which comes in behind it; and kept while another page is on screen.
function useAskedHome() {
	const here = useRouterState({
		select: ({ location }) => location.pathname === '/',
	})

	const start = useRouterState({
		select: ({ location: { state } }) =>
			`${state.__TSR_key} ${state.homeStart}`,
	})

	const q = useRouterState({
		select: ({ location }) => askedFor.parse(location.search.q),
	})

	const [asked, setAsked] = useState({ start, q })

	if (here && (asked.start !== start || asked.q !== q)) setAsked({ start, q })

	return asked
}

// Each way to home starts it over, but back finds it as it was left.
function Home() {
	const { loaderData } = useKeptMatch(Route.id)
	const { start, q } = useAskedHome()

	return <HomePage key={`${start} ${q}`} {...loaderData} q={q} />
}

// What the cook is in the middle of: tonight's dinner, then the groceries,
// whatever they are for. With no dinner picked, the groceries, then the ways to
// choose one: a country's food, or a dinner by why to make it.
function HomePage({
	now,
	popular,
	rows,
	q,
}: ReturnType<typeof useKeptMatch<'/_app/'>>['loaderData'] & {
	q: string | undefined
}) {
	const navigate = useNavigate()

	// The recipe on the stove leads, else the last one planned.
	const groceries = useNextGrocery(true, now.groceries)
	const plans = useInProgress(true, now.plans).data ?? []
	const lead = now.cooking ? undefined : plans[0]
	const leadId = now.cooking?.recipeId ?? lead?.recipeId

	return (
		<FinderPage
			q={q}
			popular={popular}
			// A search asked for by its address goes with it.
			onClose={() => {
				if (q !== undefined)
					void navigate({ to: '/', search: {}, resetScroll: false })
			}}
		>
			{(browse) => (
				<>
					<h1 className="sr-only">home</h1>
					<div className="flex flex-col gap-7 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-10">
						{leadId ? (
							<PageSection title="tonight">
								{now.cooking ? (
									<CookingUpNext
										cooking={now.cooking}
										planned={plans.find((plan) => plan.recipeId === leadId)}
									/>
								) : lead ? (
									<RecipeUpNext
										key={lead.recipeId}
										planned={lead}
										groceries={groceries}
									/>
								) : null}
								<InProgress
									recipes={plans.filter((plan) => plan.recipeId !== leadId)}
								/>
							</PageSection>
						) : null}
						<div
							className={cn('flex flex-col gap-4', !leadId && 'lg:order-last')}
						>
							<GroceryGlance
								groceries={groceries}
								restock={now.restock}
								beside={!!leadId}
							/>
							{now.hasAgent ? null : (
								<div className="hidden lg:block">
									<AskAgent />
								</div>
							)}
						</div>
						{leadId ? null : (
							<div className="flex min-w-0 flex-col gap-7">
								<SoundsGood popular={popular} onPick={browse.pick} />
								<Dinners read={rows} mine={now.mine} browse={browse} />
							</div>
						)}
					</div>
				</>
			)}
		</FinderPage>
	)
}

function SoundsGood({
	popular,
	...props
}: Omit<React.ComponentProps<typeof Cravings>, 'cravings' | 'cuisines'> & {
	popular: Parameters<typeof usePopular>[0]
}) {
	const { counts, results } = usePopular(popular)

	return (
		<Cravings
			cravings={results && cravings(counts?.cuisines ?? [], results)}
			cuisines={counts?.cuisines ?? []}
			{...props}
		/>
	)
}

// Few enough to weigh up, and even rows on a phone and wide.
const dinnersShown = 6

type Reason = 'popular' | 'uses' | 'quick' | 'mine'

// Which dinners were showing at each point in history.
const keptReason = entryMemory<Reason | undefined>()

const cookedTimes = (times: number) =>
	times === 0
		? 'not cooked yet'
		: times === 1
			? 'cooked once'
			: `cooked ${times} times`

// Dinners to choose between, a few at a time, by why: what others are making,
// the food to use up, the time there is, or the cook's own favorites.
function Dinners({
	read,
	mine,
	browse,
}: {
	read: Parameters<typeof useDinnerRows>[1]
	mine: ReturnType<typeof useKeptMatch<'/_app/'>>['loaderData']['now']['mine']
	browse: Browse
}) {
	const { data: rows, isPending } = useDinnerRows(true, read)
	const [picked, setPicked] = useEntryState(keptReason, undefined)
	const food = rows?.uses?.food

	const all = (onClick: () => void) => (
		<MoreButton onClick={onClick}>all</MoreButton>
	)

	const reasons: {
		name: Reason
		words: string
		dishes: Dish[]
		end: React.ReactNode
	}[] = [
		{
			name: 'popular' as const,
			words: 'popular',
			dishes: (rows?.popular ?? []).map(asDish),
			end: all(browse.rising),
		},
		{
			name: 'uses' as const,
			words: `use up ${food ?? ''}`,
			dishes: (rows?.uses?.dishes ?? []).map(asDish),
			end: all(() => browse.find(food ?? '')),
		},
		{
			name: 'quick' as const,
			words: 'quick',
			dishes: (rows?.quick ?? []).map(asDish),
			end: all(browse.quick),
		},
		{
			name: 'mine' as const,
			words: 'my recipes',
			dishes: mine.map((dish) => ({
				...dish,
				url: dish.sourceUrl,
				detail: cookedTimes(dish.times),
			})),
			end: <MoreLink to="/recipes">all</MoreLink>,
		},
	].filter(({ dishes }) => dishes.length)

	const reason = reasons.find(({ name }) => name === picked) ?? reasons[0]

	if (isPending)
		return (
			<PageSection title="what to make">
				<DinnersPending />
			</PageSection>
		)

	if (!reason) return null

	return (
		<PageSection title="what to make" end={reason.end}>
			<ChoiceChips
				label="why"
				choices={reasons}
				picked={reason.name}
				onPick={setPicked}
			/>
			<DinnerGrid dishes={reason.dishes.slice(0, dinnersShown)} />
		</PageSection>
	)
}
