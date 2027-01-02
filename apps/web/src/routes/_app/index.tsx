import { homeDinners } from '@cocochef/shared/cooking/home-dinners'
import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import {
	type DinnerPicks,
	noDinnerPicks,
	type Reason,
	type Search,
	useDinnerPicks,
} from '@cocochef/shared/discover/use-dinner-picks'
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
import { useState } from 'react'
import * as z from 'zod/mini'

import { ChoiceChips } from '@/components/choice-chips'
import { CountryPicks } from '@/components/country-picks'
import { DinnerGrid, DinnersPending } from '@/components/dinner-grid'
import { FinderPage } from '@/components/finder-page'
import { InProgress } from '@/components/in-progress'
import { FoodPicks } from '@/components/kitchen-glance'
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

	const plans = useInProgress(true, now.plans).data ?? []

	const { any, lead, cooking, cookingPlan, rest, started } = homeDinners(
		now.cooking,
		plans,
	)

	return (
		<FinderPage
			q={q}
			popular={popular}
			busy={any}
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
						{any ? (
							<PageSection title="your dinners">
								{cooking ? (
									<CookingUpNext cooking={cooking} planned={cookingPlan} />
								) : lead ? (
									<RecipeUpNext
										key={lead.recipeId}
										planned={lead}
										foods={now.foods}
									/>
								) : null}
								<InProgress recipes={rest} foods={now.foods} />
							</PageSection>
						) : null}
						<Dinners
							read={rows}
							popular={popular}
							foods={now.foods}
							started={started}
							browse={browse}
						/>
					</div>
				</>
			)}
		</FinderPage>
	)
}

// Which dinners were showing at each point in history, and how far down.
const keptPicks = entryMemory<DinnerPicks>()

const icons: Record<Reason, Icon> = {
	popular: FireIcon,
	quick: LightningIcon,
	country: GlobeHemisphereWestIcon,
	uses: TimerIcon,
}

// Dinners to choose between, a few at a time, by why to make one.
function Dinners({
	browse,
	...about
}: Pick<
	Parameters<typeof useDinnerPicks>[0],
	'read' | 'popular' | 'foods' | 'started'
> & {
	browse: (search: Search) => void
}) {
	const router = useRouter()
	const [picks, onPicks] = useEntryState(keptPicks, noDinnerPicks)

	const dinners = useDinnerPicks({
		...about,
		picks,
		onPicks,
		refresh: () => router.invalidate({ sync: true }),
	})

	const { title, reason, all, food, failed, showMore } = dinners

	if (dinners.isPending)
		return (
			<PageSection title={title}>
				<DinnersPending />
			</PageSection>
		)

	if (!reason) return null

	return (
		<PageSection
			title={title}
			end={
				all ? <MoreButton onClick={() => browse(all)}>all</MoreButton> : null
			}
		>
			<ChoiceChips
				label="why"
				choices={dinners.reasons.map((each) => ({
					...each,
					icon: icons[each.name],
				}))}
				picked={reason}
				onPick={dinners.setReason}
			/>
			{reason === 'country' ? <CountryPicks {...dinners.country} /> : null}
			{reason === 'uses' ? (
				<>
					<FoodPicks
						foods={food.foods}
						picked={food.picked}
						most={food.most}
						onAdd={food.onAdd}
						onPick={food.onPick}
					/>
					{food.note ? (
						<p className="text-muted-foreground">{food.note}</p>
					) : null}
				</>
			) : null}
			{dinners.loading ? (
				<DinnersPending />
			) : (
				<DinnerGrid dishes={dinners.dishes} />
			)}
			{showMore ? (
				<MoreAsScrolled onMore={showMore} />
			) : failed ? (
				<div role="alert" className="flex items-center gap-3">
					<p>{failed.says}</p>
					<Button variant="outline" onClick={failed.retry}>
						try again
					</Button>
				</div>
			) : null}
		</PageSection>
	)
}
