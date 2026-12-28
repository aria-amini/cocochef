import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import type { FinderFilters } from '@cocochef/shared/discover/use-finder'
import { ArrowRightIcon, ShoppingCartIcon } from '@phosphor-icons/react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { z } from 'zod'

import { InProgress } from '@/components/in-progress'
import { FinderPanel } from '@/components/recipe-finder'
import { RecipeGlyph } from '@/components/recipe-glyph'
import { buttonVariants } from '@/components/ui/button'
import { popularRecipes } from '@/lib/discover/server'
import { homeNow } from '@/lib/home/server'
import { useKeptMatch } from '@/lib/kept-match'
import { entryMemory, useEntryState } from '@/lib/use-entry-state'
import { cn } from '@/lib/utils/ui'

export const Route = createFileRoute('/_app/')({
	// A search asked for elsewhere ("back to results", "find a recipe") lands
	// here holding its words.
	validateSearch: z.object({
		q: z.string().max(200).optional().catch(undefined),
	}),
	loaderDeps: ({ search }) => ({ q: search.q }),
	// On a first load the list home opens on comes with the page, drawn by the
	// server. In the app, home opens without waiting for it: the finder reads
	// it as it always has. A search asked for reads its own results instead.
	loader: async ({ deps }) => {
		const [now, popular] = await Promise.all([
			homeNow(),
			deps.q || typeof window !== 'undefined'
				? undefined
				: // Only a head start: if it fails, the finder asks for it again.
					popularRecipes().catch(() => undefined),
		])

		return { now, popular }
	},
	component: Home,
})

type Now = Awaited<ReturnType<typeof homeNow>>

// The filters home had on at each point in history.
const keptFilters = entryMemory<FinderFilters>()

const weekday = new Intl.DateTimeFormat('en', { weekday: 'long' })

// The part of the day, as a cook says it.
function partOfDay(hour: number) {
	return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
}

// What the cook is in the middle of leads: a recipe still cooking, then a
// shop under way. Finding something to cook is below.
function Home() {
	const { now } = useKeptMatch(Route.id).loaderData
	// The cook's own clock, read once.
	const [today] = useState(() => new Date())

	// What narrows the search: a rating, parts of a meal, a site.
	// Kept for this point in history, so back from a recipe finds them on.
	const [filters, setFilters] = useEntryState(keptFilters, { picks: {} })

	// Recipes in progress say what's on the list for each, so the list's own
	// bar only shows once the shop is under way, or for lines none of them
	// asks for. Counted with the page, then kept live.
	const planned = useInProgress(now.signedIn)
	const inProgress = planned.data?.length ?? now.inProgress

	// The shop under way, as the cat and the bar both say it.
	const shopping =
		now.shopping && (!inProgress || now.loose > 0 || now.shopping.inCart > 0)
			? now.shopping
			: null

	const headline = now.cooking
		? 'still cooking'
		: shopping
			? 'finish shopping'
			: 'what are you making?'

	return (
		<main className="min-w-0 flex-1">
			<div className="flex w-full max-w-3xl min-w-0 flex-col gap-8 p-6 pb-28 md:p-10">
				<header className="flex items-center gap-3">
					{/* The cook, looking up; held still for those who'd rather
					    nothing moved. */}
					<picture className="shrink-0">
						<source
							srcSet="/icon-192.png"
							media="(prefers-reduced-motion: reduce)"
						/>
						<img
							src="/chef-cat.webp"
							alt=""
							width={186}
							height={192}
							className="h-16 w-auto [image-rendering:pixelated] md:h-24"
						/>
					</picture>
					{/* The cat says it: the day, then what it asks. Mid-shop, it
					    only says to finish. */}
					<div className="bg-card border-border before:bg-card before:border-border relative flex min-w-0 flex-col gap-0.5 rounded-xl border px-4 py-3 before:absolute before:top-1/2 before:-left-1.5 before:size-3 before:-translate-y-1/2 before:rotate-45 before:border-b before:border-l">
						{shopping && !now.cooking ? null : (
							<p className="text-muted-foreground text-sm font-semibold">
								it's {weekday.format(today).toLowerCase()}{' '}
								{partOfDay(today.getHours())},
							</p>
						)}
						<h1 className="text-xl font-bold md:text-3xl">{headline}</h1>
					</div>
				</header>
				{now.cooking ? (
					<StillCooking cooking={now.cooking} waiting={now.waiting} />
				) : shopping ? (
					<Shopping shopping={shopping} />
				) : null}
				{now.signedIn ? <InProgress /> : null}
				<section aria-label="find a recipe" className="flex flex-col gap-3">
					<Finder filters={filters} onFilters={setFilters} />
				</section>
			</div>
		</main>
	)
}

// The recipe being cooked: the step it is on, the one after, and the way
// back to it.
function StillCooking({
	cooking,
	waiting,
}: {
	cooking: NonNullable<Now['cooking']>
	waiting: number
}) {
	const started = Math.max(1, cooking.minutesIn)

	return (
		<section aria-label="still cooking" className="flex flex-col gap-3">
			<div className="bg-kitchen-basil/10 border-kitchen-basil/35 flex flex-col gap-4 rounded-xl border p-4">
				<div className="flex items-center gap-3">
					<span className="bg-card grid size-14 shrink-0 place-items-center rounded-xl">
						<RecipeGlyph title={cooking.title} size={28} />
					</span>
					<span className="flex min-w-0 flex-col">
						<span className="truncate text-lg font-bold">{cooking.title}</span>
						<span className="text-muted-foreground text-sm font-semibold">
							step {cooking.on} of {cooking.steps} · started{' '}
							{started < 60
								? `${started} min ago`
								: `${Math.round(started / 60)} h ago`}
						</span>
					</span>
				</div>
				<Progress
					done={cooking.step === null ? cooking.steps : cooking.on - 1}
					of={cooking.steps}
				/>
				{cooking.step ? (
					<div className="flex flex-col gap-1.5">
						<p className="flex gap-2.5 text-base">
							<span className="font-bold tabular-nums">{cooking.on}</span>
							<span className="line-clamp-3">{cooking.step}</span>
						</p>
						{cooking.next ? (
							<p className="text-muted-foreground flex gap-2.5 text-sm">
								<span className="font-bold tabular-nums">{cooking.on + 1}</span>
								<span className="line-clamp-1">next: {cooking.next}</span>
							</p>
						) : null}
					</div>
				) : null}
				<Link
					to="/recipes/$recipeId"
					params={{ recipeId: cooking.recipeId }}
					className={buttonVariants({ size: 'lg' })}
				>
					back to it
				</Link>
			</div>
			{waiting ? (
				<Link
					to="/groceries"
					className="border-border hover:border-foreground/30 flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 text-sm font-bold transition-colors"
				>
					{waiting} on your list
					<ArrowRightIcon size={14} weight="bold" aria-hidden />
				</Link>
			) : null}
		</section>
	)
}

// A shop under way, in one line: how far along, and the way to the list.
function Shopping({ shopping }: { shopping: NonNullable<Now['shopping']> }) {
	return (
		<Link
			to="/groceries"
			aria-label={`groceries: ${shopping.inCart} of ${shopping.total} in the cart`}
			className="bg-kitchen-yolk/15 border-kitchen-yolk/60 hover:border-kitchen-yolk flex min-h-14 items-center gap-3 rounded-xl border px-4 transition-colors"
		>
			<ShoppingCartIcon
				size={18}
				weight="bold"
				aria-hidden
				className="shrink-0"
			/>
			<span className="shrink-0 text-sm font-bold tabular-nums">
				{shopping.inCart} of {shopping.total} in the cart
			</span>
			<Progress done={shopping.inCart} of={shopping.total} />
			<ArrowRightIcon
				size={14}
				weight="bold"
				aria-hidden
				className="shrink-0"
			/>
		</Link>
	)
}

// How far along, as a bar.
function Progress({ done, of }: { done: number; of: number }) {
	return (
		<progress
			value={done}
			max={Math.max(1, of)}
			className={cn(
				'h-2 w-full overflow-hidden rounded-full',
				'[&::-webkit-progress-bar]:bg-foreground/10 [&::-webkit-progress-value]:bg-kitchen-basil [&::-moz-progress-bar]:bg-kitchen-basil',
			)}
		/>
	)
}

// The search laid flat on the page: a recipe picked opens its own page.
function Finder({
	filters,
	onFilters,
}: {
	filters: FinderFilters
	onFilters: (filters: FinderFilters) => void
}) {
	const { popular } = useKeptMatch(Route.id).loaderData

	const input = useRef<HTMLInputElement>(null)
	const { q } = useKeptMatch(Route.id).search

	return (
		<div className="bg-card border-border flex flex-col overflow-hidden rounded-xl border">
			<FinderPanel
				// A new search asked for starts the box over with its words.
				key={q ?? ''}
				inputRef={input}
				defaultQuery={q ?? ''}
				close={() => undefined}
				inline={{ filters, onFilters, focus: q !== undefined, popular }}
			/>
		</div>
	)
}
