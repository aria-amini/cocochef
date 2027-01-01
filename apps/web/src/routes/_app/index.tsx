import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import { cuisinesIn } from '@cocochef/shared/discover/areas'
import { cravings } from '@cocochef/shared/discover/ideas'
import {
	useDinnerRows,
	useDinnersUsing,
	useMoreDinners,
} from '@cocochef/shared/discover/use-dinner-rows'
import { usePopular } from '@cocochef/shared/discover/use-popular'
import { stockFood } from '@cocochef/shared/pantry/use-kitchen'
import {
	FireIcon,
	GlobeHemisphereWestIcon,
	type Icon,
	LightningIcon,
	TimerIcon,
} from '@phosphor-icons/react'
import {
	createFileRoute,
	useNavigate,
	useRouter,
	useRouterState,
} from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import * as z from 'zod/mini'

import { ChoiceChips } from '@/components/choice-chips'
import {
	asDish,
	DinnerGrid,
	DinnersPending,
	type Dish,
} from '@/components/dinner-grid'
import { CountryPicks } from '@/components/feeling'
import { type Browse, FinderPage } from '@/components/finder-page'
import { InProgress } from '@/components/in-progress'
import {
	FoodPicks,
	foodsToCook,
	type KitchenFood,
} from '@/components/kitchen-glance'
import { MoreAsScrolled } from '@/components/more-as-scrolled'
import { MoreButton, PageSection } from '@/components/page-section'
import { Button } from '@/components/ui/button'
import { CookingUpNext, RecipeUpNext } from '@/components/up-next'
import { signInFirst } from '@/lib/auth/functions'
import { dinnerRows, popularRecipes } from '@/lib/discover/server'
import { homeNow } from '@/lib/home/server'
import { useKeptMatch } from '@/lib/kept-match'
import { entryMemory, useEntryState } from '@/lib/use-entry-state'
import { ifValid } from '@/lib/utils/search'

// The words a search was asked for with. Digits come off the address as a number;
// anything else was never a search.
const askedFor = ifValid(
	z.pipe(
		z.union([z.string(), z.number()]),
		z.transform((words) => String(words).slice(0, 200)),
	),
)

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
		const popular = first ? popularRecipes().catch(() => undefined) : undefined
		const rows = first ? dinnerRows().catch(() => undefined) : undefined

		const now = await homeNow()

		// Nobody signed in has no use for the dinners, so doesn't wait for them.
		if (!now.signedIn) throw signInFirst(location)

		return { now, popular: await popular, rows: await rows }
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

// What comes next leads. With no dinner picked, that is dinners to choose from,
// by why to make one. Once one is, it is the dinner, with the way to shop for it
// and then to cook it; and what else could be made comes after. Groceries and the pantry have pages of their own.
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
	const plans = useInProgress(true, now.plans).data ?? []
	const lead = now.cooking ? undefined : plans[0]
	const leadId = now.cooking?.recipeId ?? lead?.recipeId

	// One dinner gets the big card. More are all alike, as none is the main one.
	const several =
		plans.length > 1 && plans.some((plan) => plan.recipeId === leadId)

	return (
		<FinderPage
			q={q}
			popular={popular}
			busy={!!leadId}
			// A search asked for by its address goes with it.
			onClose={() => {
				if (q !== undefined)
					void navigate({ to: '/', search: {}, resetScroll: false })
			}}
		>
			{(browse) => (
				<>
					<h1 className="sr-only">home</h1>
					<div className="mx-auto flex w-full max-w-4xl flex-col gap-7">
						{leadId ? (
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
						<Dinners
							read={rows}
							popular={popular}
							foods={now.foods}
							started={[
								...(leadId ? [leadId] : []),
								...plans.map((plan) => plan.recipeId),
							]}
							browse={browse}
						/>
					</div>
				</>
			)}
		</FinderPage>
	)
}

// Even rows on a phone and wide. As many again come as the end is scrolled to.
const dinnersShown = 12

type Reason = 'popular' | 'quick' | 'country' | 'uses'

// Which dinners were showing at each point in history.
const keptReason = entryMemory<Reason | undefined>()

// Which country's food, or which area's.
const keptCountry = entryMemory<string | undefined>()

// How many had been scrolled to.
const keptShown = entryMemory<number>()

// Which foods were being used up.
const keptFoods = entryMemory<readonly string[] | undefined>()

// More than this at once and no dinner takes them.
const foodsAtMost = 3

// Dinners to choose between, a few at a time, by why: what others are making,
// the time there is, a country's food, or the food to use up.
function Dinners({
	read,
	popular,
	foods,
	started,
	browse,
}: {
	read: Parameters<typeof useDinnerRows>[1]
	popular: Parameters<typeof usePopular>[0]
	foods: readonly KitchenFood[]
	// Already shown as tonight's.
	started: readonly string[]
	browse: Browse
}) {
	const { data: rows, isPending } = useDinnerRows(true, read)
	const [picked, setPicked] = useEntryState(keptReason, undefined)
	const [chosen, setChosen] = useEntryState(keptFoods, undefined)
	const [shown, setShown] = useEntryState(keptShown, dinnersShown)
	const morePopular = useMoreDinners('popular')
	const moreQuick = useMoreDinners('quick')
	const { counts, results } = usePopular(popular)
	const cuisines = counts?.cuisines ?? []
	const countries = cravings(cuisines, results ?? [])
	const [pickedCountry, setCountry] = useEntryState(keptCountry, undefined)
	const country = pickedCountry ?? countries[0]?.part.name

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

	const router = useRouter()
	const { soon, rest } = foodsToCook(foods)

	// The one that won't keep, until the cook says.
	const first = rows?.uses?.food ?? (soon[0] ?? rest[0])?.name

	const usingUp = (chosen ?? (first ? [first] : [])).filter((name) =>
		foods.some((food) => food.name === name),
	)

	const picks = useRef(usingUp)

	useEffect(() => {
		picks.current = usingUp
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
	const title = started.length ? 'make something else' : 'what to make'

	// Whether there are more to read, or to try again.
	const goesOn = ({ data, isError, hasNextPage }: typeof morePopular) =>
		isError || !data || hasNextPage

	const lots = ({ data }: typeof morePopular) =>
		data?.pages.flatMap(({ dishes }) => dishes) ?? []

	const reasons: {
		name: Reason
		words: string
		icon: Icon
		dishes: Dish[]
		// Where the ones past these come from, if there are any.
		more?: typeof morePopular
		all: (() => void) | undefined
	}[] = [
		{
			name: 'popular' as const,
			words: 'popular',
			icon: FireIcon,
			dishes: fresh([...(rows?.popular ?? []), ...lots(morePopular)]).map(
				asDish,
			),
			more: morePopular,
			all: browse.rising,
		},
		{
			name: 'quick' as const,
			words: 'quick',
			icon: LightningIcon,
			dishes: fresh([...(rows?.quick ?? []), ...lots(moreQuick)]).map(asDish),
			more: moreQuick,
			all: browse.quick,
		},
		{
			name: 'country' as const,
			words: 'country',
			icon: GlobeHemisphereWestIcon,
			dishes: fresh(lots(fromCountry)).map(asDish),
			more: fromCountry,
			all: country
				? () => browse.pick({ kind: 'cuisine', names: cuisinesIn(country) })
				: undefined,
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

	if (isPending)
		return (
			<PageSection title={title}>
				<DinnersPending />
			</PageSection>
		)

	if (!reason) return null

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

	const forFood = reason.name === 'uses' && usingUp.length > 0
	const { more } = reason
	const unread = !!more && !more.isError && goesOn(more)

	const showMore = () => {
		if (shown < reason.dishes.length) setShown(shown + dinnersShown)

		if (
			unread &&
			!more.isFetching &&
			shown + dinnersShown > reason.dishes.length
		)
			void more.fetchNextPage()
	}

	const addFood = async (text: string) => {
		const name = await stockFood(text, () => router.invalidate({ sync: true }))
		// As picked by now, not as it was before the food was saved.
		const now = picks.current

		if (name && !now.includes(name) && now.length < foodsAtMost)
			setChosen([...now, name])
	}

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
				onPick={(name) => {
					setPicked(name)
					setShown(dinnersShown)
				}}
			/>
			{reason.name === 'country' ? (
				<CountryPicks
					cravings={countries}
					cuisines={cuisines}
					picked={country}
					pickedPhoto={reason.dishes[0]?.imageUrl}
					onPick={(name) => {
						setCountry(name)
						setShown(dinnersShown)
					}}
				/>
			) : null}
			{reason.name === 'uses' ? (
				<>
					<FoodPicks
						foods={foods}
						picked={usingUp}
						most={foodsAtMost}
						onAdd={(text) => void addFood(text)}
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
			{!reason.dishes.length &&
			(forFood
				? using.isLoading || using.isPlaceholderData
				: more?.isLoading) ? (
				<DinnersPending />
			) : (
				<DinnerGrid dishes={reason.dishes.slice(0, shown)} />
			)}
			{shown < reason.dishes.length || unread ? (
				<MoreAsScrolled onMore={showMore} />
			) : more?.isError ? (
				<div role="alert" className="flex items-center gap-3">
					<p>couldn&apos;t load more dinners.</p>
					<Button variant="outline" onClick={() => void more.fetchNextPage()}>
						try again
					</Button>
				</div>
			) : forFood && using.isError && !takers ? (
				<div role="alert" className="flex items-center gap-3">
					<p>couldn&apos;t load dinners with {usingUp.join(' or ')}.</p>
					<Button variant="outline" onClick={() => void using.refetch()}>
						try again
					</Button>
				</div>
			) : null}
		</PageSection>
	)
}
