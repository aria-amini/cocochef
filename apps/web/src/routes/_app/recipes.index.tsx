import { useCooked } from '@cocochef/shared/cooking/use-plans'
import type { Readiness } from '@cocochef/shared/pantry/readiness'
import {
	progressOf,
	type ShelfKind,
	shelfKinds,
	shelfSections,
	type ShelfRecipe,
} from '@cocochef/shared/recipes/shelf'
import { tileColorFor } from '@cocochef/shared/recipes/tile-color'
import {
	ArrowRightIcon,
	GlobeHemisphereWestIcon,
	LinkSimpleIcon,
	LockSimpleIcon,
	PlusIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
	createContext,
	startTransition,
	useContext,
	useOptimistic,
	useState,
} from 'react'
import { toast } from 'sonner'

import { ChoiceChips } from '@/components/choice-chips'
import { FinderPage } from '@/components/finder-page'
import { PendingPage } from '@/components/page-pending'
import { PageSection } from '@/components/page-section'
import { RecipeTileFace, recipeTileClassName } from '@/components/recipe-tile'
import { SaveChip } from '@/components/save-chip'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { authClient } from '@/lib/auth/client'
import { signInFirst } from '@/lib/auth/functions'
import { useKeptMatch } from '@/lib/kept-match'
import {
	listShelf,
	listShelfReadiness,
	removeSavedRecipe,
	saveRecipe,
} from '@/lib/recipes/server'
import { entryMemory, useEntryOf, useEntryState } from '@/lib/use-entry-state'

export const Route = createFileRoute('/_app/recipes/')({
	staticData: { header: 'none', ownSearch: true },
	loader: async ({ location }) => {
		const shelf = await listShelf()

		if (!shelf.signedIn) throw signInFirst(location)

		return shelf
	},
	head: () => ({ meta: [{ title: 'recipes · cocochef' }] }),
	pendingComponent: ShelfPending,
	component: Recipes,
})

type Recipe = ShelfRecipe

// Four even columns from a tablet up, two on a phone.
const shelfGridClassName =
	'grid grid-cols-2 gap-4 md:auto-rows-[var(--spacing-tile)] md:grid-cols-4'

// Takes a recipe off the shelf on screen, until the server's shelf arrives.
const ClearOff = createContext<(id: string) => void>(() => {})

// The shelf on its way: a section's name, then a grid of photo tiles, each a
// photo over its name.
function ShelfPending() {
	return (
		<PendingPage title="recipes" className="gap-8">
			<div className="flex flex-col gap-3">
				<Skeleton kind="line" className="h-7 w-40" />
				<div className={shelfGridClassName}>
					{Array.from({ length: 8 }, (_, i) => (
						<div
							key={i}
							className={recipeTileClassName({
								color: 'cream',
								photo: true,
								className: 'hover:shadow-none',
							})}
						>
							<Skeleton kind="fill" className="min-h-0 flex-1" />
							<div className="border-border flex shrink-0 flex-col gap-1.5 border-t px-2.5 py-2">
								<Skeleton kind="line" className="h-3.5 w-4/5" />
								<Skeleton kind="line" className="h-3 w-1/2" />
							</div>
						</div>
					))}
				</div>
			</div>
		</PendingPage>
	)
}

// Which of your recipes were showing at each point in history.
const keptKind = entryMemory<ShelfKind | undefined>()

// Your own recipes, under the box to find any. Each way here starts them over,
// but back finds them, and a search over them, as they were left.
function Recipes() {
	return (
		<FinderPage key={useEntryOf('/recipes')}>
			{() => (
				<>
					<h1 className="sr-only">recipes</h1>
					<Shelf />
				</>
			)}
		</FinderPage>
	)
}

// Your recipes: the ones you saved, the ones you wrote, drafts first, and the
// ones you cooked lately.
function Shelf() {
	const { recipes: loaded, viewerId } = useKeptMatch(Route.id).loaderData

	// A recipe taken off leaves at once. The shelf the server sends back takes
	// over once it arrives, and brings it back if that failed.
	const [recipes, clearOff] = useOptimistic(loaded, (all, gone: string) =>
		all.filter((recipe) => recipe.id !== gone),
	)

	const account = authClient.useSession().data?.user
	const me = viewerId ?? account?.id

	// Asked after the shelf draws, and again each time it opens, since the
	// pantry and the list change elsewhere.
	const readiness = useQuery({
		queryKey: ['shelf-readiness', me],
		queryFn: () => listShelfReadiness(),
		enabled: !!me,
	}).data

	const meals = useCooked(!!me)
	const cooked = meals.data
	const { drafts, own, saved } = shelfSections(recipes, [], me)
	const [picked, setPicked] = useEntryState(keptKind, undefined)

	// It opens on what there is, and stays there when that is taken off.
	const opening =
		!saved.length && own.length + drafts.length ? 'made by you' : 'saved'

	const [opened, setOpened] = useState<ShelfKind>()

	if (!opened && recipes.length) setOpened(opening)

	const kind = picked ?? opened ?? opening

	return (
		<ClearOff value={clearOff}>
			<PageSection
				title="your recipes"
				end={
					<Link
						to="/recipes/new"
						aria-label="add a recipe"
						className={buttonVariants({ variant: 'secondary', size: 'sm' })}
					>
						<PlusIcon weight="bold" aria-hidden />
						add
					</Link>
				}
			>
				<ChoiceChips
					label="show"
					choices={shelfKinds.map((name) => ({ name }))}
					picked={kind}
					onPick={setPicked}
				/>
				{kind === 'saved' ? (
					saved.length ? (
						<div className={shelfGridClassName}>
							{saved.map((recipe) => (
								<RecipeTile
									key={recipe.id}
									recipe={recipe}
									ready={readiness?.[recipe.id]}
									saved
								/>
							))}
						</div>
					) : (
						<None>recipes you save show here</None>
					)
				) : kind === 'made by you' ? (
					<>
						{drafts.length ? <Drafts drafts={drafts} /> : null}
						{own.length ? (
							<div className={shelfGridClassName}>
								{own.map((recipe) => (
									<RecipeTile
										key={recipe.id}
										recipe={recipe}
										ready={readiness?.[recipe.id]}
										seenBy={recipe.visibility ?? 'private'}
									/>
								))}
							</div>
						) : drafts.length ? null : (
							<None>write your own, or bring one in from a link</None>
						)}
					</>
				) : cooked?.length ? (
					<div className={shelfGridClassName}>
						{cooked.map((meal) => (
							<Link
								key={meal.id}
								to="/recipes/$recipeId"
								params={{ recipeId: meal.recipeId }}
								className={recipeTileClassName({
									color: tileColorFor(meal.recipeId),
									photo: !!meal.imageUrl,
								})}
							>
								<RecipeTileFace
									title={meal.title}
									imageUrl={meal.imageUrl}
									detail={dayOf(meal.cookedAt)}
								/>
							</Link>
						))}
					</div>
				) : cooked ? (
					<None>recipes you finish cooking show here</None>
				) : meals.isError ? (
					<div className="flex flex-col items-start gap-3">
						<None>couldn&apos;t load what you cooked</None>
						<Button variant="outline" onClick={() => void meals.refetch()}>
							try again
						</Button>
					</div>
				) : null}
			</PageSection>
		</ClearOff>
	)
}

function None({ children }: { children: React.ReactNode }) {
	return <p className="text-muted-foreground py-2 text-base">{children}</p>
}

const weekday = new Intl.DateTimeFormat('en', { weekday: 'long' })

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

// The day it was, as it would be said.
function dayOf(cookedAt: Date) {
	const midnight = (of: Date) => new Date(of).setHours(0, 0, 0, 0)

	const days = Math.round(
		(midnight(new Date()) - midnight(cookedAt)) / 86_400_000,
	)

	if (days <= 0) return 'today'

	if (days === 1) return 'yesterday'

	return (days < 7 ? weekday : date).format(cookedAt).toLowerCase()
}

// Who can see a recipe of yours, said once on its tile.
const seenByLabels = {
	private: { label: 'only you', icon: LockSimpleIcon },
	unlisted: { label: 'by link', icon: LinkSimpleIcon },
	public: { label: 'public', icon: GlobeHemisphereWestIcon },
} as const

function RecipeTile({
	recipe,
	seenBy,
	saved = false,
	ready,
}: {
	recipe: Recipe
	ready?: Readiness | undefined
	seenBy?: keyof typeof seenByLabels | undefined
	// Saved from someone else, it can be taken off from its corner.
	saved?: boolean
}) {
	const seen = seenBy ? seenByLabels[seenBy] : undefined

	return (
		<div className="relative">
			{saved ? <UnsaveChip recipe={recipe} /> : null}
			<Link
				to="/recipes/$recipeId"
				params={{ recipeId: recipe.id }}
				className={recipeTileClassName({
					color: tileColorFor(recipe.id),
					photo: !!recipe.imageUrl,
				})}
			>
				{seen ? (
					<span
						aria-hidden
						title={seen.label}
						className="bg-card/90 border-border absolute top-2 left-2 z-10 grid size-7 place-items-center rounded-md border"
					>
						<seen.icon size={14} weight="bold" aria-hidden />
					</span>
				) : null}
				<RecipeTileFace
					title={recipe.title}
					imageUrl={recipe.imageUrl}
					ready={ready}
				/>
			</Link>
		</div>
	)
}

// Takes a saved recipe off the shelf from its tile, with a moment to take it
// back.
function UnsaveChip({ recipe }: { recipe: Recipe }) {
	const router = useRouter()
	const clearOff = useContext(ClearOff)

	// It leaves the shelf at the tap; the toast and its undo come once the
	// server has it, and a failure puts it back.
	function unsave() {
		startTransition(async () => {
			clearOff(recipe.id)

			try {
				const removed = await removeSavedRecipe({ data: { id: recipe.id } })

				toast.success('taken off your recipes', {
					position: 'bottom-center',
					action: {
						label: 'undo',
						onClick: () =>
							void saveRecipe({
								data: { id: recipe.id, notes: removed?.notes ?? undefined },
							}).then(() => router.invalidate()),
					},
				})
			} catch {
				toast.error("couldn't take it off — try again")
			}

			// Drops any read already on its way, which started before this change,
			// and waits for the fresh one (sync), so the change shown stays until
			// it lands. The change is made; a failed read leaves the page.
			await router.invalidate({ sync: true }).catch(() => undefined)
		})
	}

	return <SaveChip title={recipe.title} saved saving={false} toggle={unsave} />
}

// Recipes still being written: dashed and unfilled, each saying how far it has
// got, and one tap from carrying on.
function Drafts({ drafts }: { drafts: Recipe[] }) {
	return (
		<ul aria-label="drafts" className="mb-1 flex flex-col gap-2">
			{drafts.map((recipe) => (
				<li key={recipe.id}>
					<Link
						to="/recipes/$recipeId"
						params={{ recipeId: recipe.id }}
						className="border-input hover:border-foreground/60 group flex min-h-16 items-center gap-3 rounded-xl border border-dashed px-4 py-3 transition-colors"
					>
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="truncate text-base font-bold">
								{recipe.title}
							</span>
							<span className="text-muted-foreground text-sm font-semibold">
								draft · {progressOf(recipe.written)}
							</span>
						</span>
						<ArrowRightIcon
							size={16}
							weight="bold"
							aria-hidden
							className="text-muted-foreground shrink-0"
						/>
					</Link>
				</li>
			))}
		</ul>
	)
}
