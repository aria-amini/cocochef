import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import { cravings } from '@cocochef/shared/discover/ideas'
import {
	useDinnerRows,
	useDinnersUsing,
} from '@cocochef/shared/discover/use-dinner-rows'
import { usePopular } from '@cocochef/shared/discover/use-popular'
import { useNextGrocery } from '@cocochef/shared/groceries/use-next-grocery'
import {
	FireIcon,
	type Icon,
	LightningIcon,
	TimerIcon,
} from '@phosphor-icons/react'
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
import { GroceryCard, GroceryGlance } from '@/components/grocery-glance'
import { InProgress } from '@/components/in-progress'
import {
	FoodPicks,
	foodsToCook,
	type KitchenFood,
} from '@/components/kitchen-glance'
import { MoreButton, PageSection } from '@/components/page-section'
import { CookingUpNext, RecipeUpNext } from '@/components/up-next'
import { signInFirst } from '@/lib/auth/functions'
import { dinnerRows, popularRecipes } from '@/lib/discover/server'
import { homeNow } from '@/lib/home/server'
import { useKeptMatch } from '@/lib/kept-match'
import { entryMemory, useEntryState } from '@/lib/use-entry-state'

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

// What comes next leads. With no dinner picked, that is the ways to choose one: a
// country's food, or a dinner by why to make it. Once one is, it is the list
// while its food is still to buy, then the recipe; and what else could be made
// shrinks to a row.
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

	// One dinner gets the big card. More are all alike, as none is the main one.
	const several =
		plans.length > 1 && plans.some((plan) => plan.recipeId === leadId)

	// The list leads until one of them can be cooked.
	const toBuy =
		!!lead &&
		plans.every((plan) =>
			groceries.waiting.some((line) =>
				line.recipes.some((recipe) => recipe.id === plan.recipeId),
			),
		)

	// Ticking the last of it doesn't move the page under the finger: the recipe
	// leads once the shop is done, or from the next visit.
	const [wasToBuy, setWasToBuy] = useState(toBuy)
	const shopping = !!lead && (toBuy || (wasToBuy && groceries.total > 0))

	if (toBuy && !wasToBuy) setWasToBuy(true)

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
					<div className="flex flex-col gap-7 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-10">
						{shopping ? (
							<GroceryCard leads groceries={groceries} />
						) : leadId ? (
							<PageSection title="your dinners">
								{several ? null : now.cooking ? (
									<CookingUpNext
										cooking={now.cooking}
										planned={plans.find((plan) => plan.recipeId === leadId)}
									/>
								) : lead ? (
									<RecipeUpNext
										key={lead.recipeId}
										planned={lead}
										foods={now.foods}
									/>
								) : null}
								<InProgress
									recipes={
										several
											? plans
											: plans.filter((plan) => plan.recipeId !== leadId)
									}
									foods={now.foods}
								/>
							</PageSection>
						) : null}
						<div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
							{shopping ? (
								<PageSection title="your dinners">
									<InProgress recipes={plans} foods={now.foods} />
								</PageSection>
							) : (
								<GroceryGlance
									groceries={groceries}
									foods={now.foods}
									beside={!!leadId}
								/>
							)}
						</div>
						<div className="flex min-w-0 flex-col gap-7 lg:col-start-1">
							{leadId ? null : (
								<SoundsGood popular={popular} onPick={browse.pick} />
							)}
							<Dinners
								read={rows}
								foods={now.foods}
								started={[
									...(leadId ? [leadId] : []),
									...plans.map((plan) => plan.recipeId),
								]}
								browse={browse}
							/>
						</div>
					</div>
					{now.hasAgent ? null : <AskAgent />}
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

type Reason = 'popular' | 'quick' | 'uses'

// Which dinners were showing at each point in history.
const keptReason = entryMemory<Reason | undefined>()

// Which foods were being used up.
const keptFoods = entryMemory<readonly string[] | undefined>()

// More than this at once and no dinner takes them.
const foodsAtMost = 3

// Dinners to choose between, a few at a time, by why: what others are making,
// the time there is, or the food to use up.
function Dinners({
	read,
	foods,
	started,
	browse,
}: {
	read: Parameters<typeof useDinnerRows>[1]
	foods: readonly KitchenFood[]
	// Already shown as tonight's.
	started: readonly string[]
	browse: Browse
}) {
	const { data: rows, isPending } = useDinnerRows(true, read)
	const [picked, setPicked] = useEntryState(keptReason, undefined)
	const [chosen, setChosen] = useEntryState(keptFoods, undefined)
	const { soon, rest } = foodsToCook(foods)

	// The one that won't keep, until the cook says.
	const first = rows?.uses?.food ?? (soon[0] ?? rest[0])?.name

	const usingUp = (chosen ?? (first ? [first] : [])).filter((name) =>
		foods.some((food) => food.name === name),
	)

	const fresh = <Each extends { recipeId: string }>(dishes: readonly Each[]) =>
		dishes.filter(({ recipeId }) => !started.includes(recipeId))

	const using = useDinnersUsing(
		usingUp,
		picked === 'uses' ||
			(!fresh(rows?.popular ?? []).length && !fresh(rows?.quick ?? []).length),
	)

	// Read with the page, for the food it starts on.
	const usingFirst =
		rows?.uses && usingUp.length === 1 && usingUp[0] === rows.uses.food
			? rows.uses.dishes.map((dish) => ({ ...dish, uses: usingUp }))
			: undefined

	const usable = using.data ?? usingFirst
	const takers = usable && fresh(usable)
	const title = started.length ? 'make something else' : 'what to make'

	const reasons: {
		name: Reason
		words: string
		icon: Icon
		dishes: Dish[]
		all: (() => void) | undefined
	}[] = [
		{
			name: 'popular' as const,
			words: 'popular',
			icon: FireIcon,
			dishes: fresh(rows?.popular ?? []).map(asDish),
			all: browse.rising,
		},
		{
			name: 'quick' as const,
			words: 'quick',
			icon: LightningIcon,
			dishes: fresh(rows?.quick ?? []).map(asDish),
			all: browse.quick,
		},
		{
			name: 'uses' as const,
			words: 'use up',
			icon: TimerIcon,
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
			all: usingUp.length ? () => browse.find(usingUp.join(' ')) : undefined,
		},
	].filter(({ name, dishes }) =>
		name === 'uses' ? !!first : dishes.length > 0,
	)

	const reason = reasons.find(({ name }) => name === picked) ?? reasons[0]

	if (isPending)
		return (
			<PageSection title={title}>
				<DinnersPending />
			</PageSection>
		)

	if (!reason) return null

	const note = !usingUp.length
		? 'tap the food you want to use up'
		: takers?.length === 0
			? `no dinners with ${usingUp.join(' or ')}`
			: usingUp.length > 1 &&
				  takers?.every((dish) => dish.uses.length < usingUp.length)
				? 'nothing takes all of those, but these come close'
				: undefined

	return (
		<PageSection
			title={title}
			end={
				reason.all ? <MoreButton onClick={reason.all}>all</MoreButton> : null
			}
		>
			<ChoiceChips
				label="why"
				choices={reasons}
				picked={reason.name}
				onPick={setPicked}
			/>
			{reason.name === 'uses' ? (
				<>
					<FoodPicks
						foods={foods}
						picked={usingUp}
						most={foodsAtMost}
						onPick={(food) =>
							setChosen(
								usingUp.includes(food)
									? usingUp.filter((other) => other !== food)
									: [...usingUp, food],
							)
						}
					/>
					{note && !(usingUp.length && using.isPlaceholderData) ? (
						<p className="text-muted-foreground">{note}</p>
					) : null}
				</>
			) : null}
			<DinnerGrid
				oneRow={started.length > 0}
				dishes={reason.dishes.slice(0, dinnersShown)}
			/>
		</PageSection>
	)
}
