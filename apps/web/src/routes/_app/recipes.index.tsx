import { useCooked } from '@cocochef/shared/cooking/use-plans'
import {
	progressOf,
	type ShelfKind,
	shelfKinds,
	shelfSections,
	type ShelfRecipe,
} from '@cocochef/shared/recipes/shelf'
import { tileColorFor } from '@cocochef/shared/recipes/tile-color'
import { shareable, type Picks } from '@cocochef/shared/sharing/use-publishing'
import {
	ArrowRightIcon,
	PlusIcon,
	ShareNetworkIcon,
} from '@phosphor-icons/react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
	createContext,
	startTransition,
	useContext,
	useOptimistic,
} from 'react'
import { toast } from 'sonner'

import { ChoiceChips } from '@/components/choice-chips'
import { FinderPage } from '@/components/finder-page'
import { PendingPage } from '@/components/page-pending'
import { PageSection } from '@/components/page-section'
import { RecipeThumb } from '@/components/recipe-thumb'
import { RecipeTileFace, recipeTileClassName } from '@/components/recipe-tile'
import { SaveChip } from '@/components/save-chip'
import { ShareRecipes } from '@/components/share-recipes'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { authClient } from '@/lib/auth/client'
import { signInFirst } from '@/lib/auth/functions'
import { useKeptMatch } from '@/lib/kept-match'
import { listShelf, removeSavedRecipe, saveRecipe } from '@/lib/recipes/server'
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
const keptKind = entryMemory<ShelfKind>()

// While picking what to share, the recipes changed so far.
const keptSharing = entryMemory<Picks | undefined>()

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

// Your recipes, drafts first, then those you saved and wrote together, the latest
// leading; and the ones you cooked lately.
function Shelf() {
	const { recipes: loaded, viewerId } = useKeptMatch(Route.id).loaderData

	// A recipe taken off leaves at once. The shelf the server sends back takes
	// over once it arrives, and brings it back if that failed.
	const [recipes, clearOff] = useOptimistic(loaded, (all, gone: string) =>
		all.filter((recipe) => recipe.id !== gone),
	)

	const account = authClient.useSession().data?.user
	const me = viewerId ?? account?.id

	const meals = useCooked(!!me)
	const cooked = meals.data
	const { mine, drafts } = shelfSections(recipes, [], me)
	const written = new Set(drafts)
	const finished = recipes.filter((recipe) => !written.has(recipe))
	const [kind, setKind] = useEntryState(keptKind, 'all')

	const [sharing, setSharing] = useEntryState(keptSharing, undefined)
	const toShare = shareable(recipes, me)

	if (sharing)
		return (
			<div className="w-full max-w-2xl">
				<ShareRecipes
					recipes={toShare}
					picks={sharing}
					onPick={setSharing}
					onClose={() => setSharing(undefined)}
				/>
			</div>
		)

	// With none to show, adding one is what the page is for, until there's one. A
	// cook with recipes isn't asked to add one to cook it.
	const first = !recipes.length && (kind === 'all' || cooked?.length === 0)

	return (
		<ClearOff value={clearOff}>
			<PageSection
				title="your recipes"
				end={
					first ? null : (
						<div className="flex gap-2">
							{/* Only the ones made by the cook: a saved one is public already. */}
							{toShare.length && kind === 'all' ? (
								<Button
									variant="secondary"
									size="sm"
									aria-label="share recipes"
									onClick={() => setSharing({})}
								>
									<ShareNetworkIcon weight="bold" aria-hidden />
									share
								</Button>
							) : null}
							<Link
								to="/recipes/new"
								aria-label="add a recipe"
								className={buttonVariants({ variant: 'secondary', size: 'sm' })}
							>
								<PlusIcon weight="bold" aria-hidden />
								add
							</Link>
						</div>
					)
				}
			>
				<ChoiceChips
					label="show"
					choices={shelfKinds.map((name) => ({ name }))}
					picked={kind}
					onPick={setKind}
				/>
				{first ? (
					<FirstRecipe>{noneYet[kind]}</FirstRecipe>
				) : kind === 'all' ? (
					<>
						{drafts.length ? <Drafts drafts={drafts} /> : null}
						{finished.length ? (
							<div className={shelfGridClassName}>
								{finished.map((recipe) => (
									<RecipeTile
										key={recipe.id}
										recipe={recipe}
										saved={!mine(recipe)}
									/>
								))}
							</div>
						) : null}
					</>
				) : cooked?.length ? (
					<MealLog meals={cooked} />
				) : cooked ? (
					<None>{noneYet.cooked}</None>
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

const noneYet: Record<ShelfKind, string> = {
	all: 'write your own, or bring one in from a link. recipes you save show here too',
	cooked: 'recipes you finish cooking show here',
}

// Where the first recipe will go: dashed until there is one.
function FirstRecipe({ children }: { children: React.ReactNode }) {
	return (
		<Link
			to="/recipes/new"
			aria-label="add a recipe"
			className="border-foreground/30 hover:border-foreground/60 flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors md:max-w-md"
		>
			<PlusIcon size={32} weight="bold" aria-hidden />
			<span className="flex flex-col gap-1">
				<span className="text-xl font-bold">add a recipe</span>
				<span className="text-muted-foreground text-base">{children}</span>
			</span>
		</Link>
	)
}

function None({ children }: { children: React.ReactNode }) {
	return <p className="text-muted-foreground py-2 text-base">{children}</p>
}

const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' })

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

const dateAndYear = new Intl.DateTimeFormat('en', {
	month: 'short',
	day: 'numeric',
	year: 'numeric',
})

// "dec 28 mon", or with its year instead once that has passed.
function dayOf(cookedAt: Date) {
	return cookedAt.getFullYear() === new Date().getFullYear()
		? { date: date.format(cookedAt), weekday: weekday.format(cookedAt) }
		: { date: dateAndYear.format(cookedAt), weekday: undefined }
}

// What you cooked and when, a line each, newest first. A day is said once,
// however much was cooked on it.
function MealLog({
	meals,
}: {
	meals: NonNullable<ReturnType<typeof useCooked>['data']>
}) {
	return (
		<ol aria-label="cooked" className="divide-border w-full max-w-2xl divide-y">
			{meals.map(
				({ id, recipeId, cookedAt, title, imageUrl, siteName }, at) => {
					const before = meals[at - 1]

					const sameDay =
						before?.cookedAt.toDateString() === cookedAt.toDateString()

					const day = dayOf(cookedAt)

					return (
						<li key={id}>
							<Link
								to="/recipes/$recipeId"
								params={{ recipeId }}
								className="hover:bg-muted/60 flex min-h-11 items-center gap-3 py-1 transition-colors"
							>
								<time
									dateTime={cookedAt.toISOString()}
									className="text-muted-foreground w-24 shrink-0 text-sm lowercase tabular-nums"
								>
									<span className={sameDay ? 'sr-only' : undefined}>
										<span className="text-foreground font-semibold">
											{day.date}
										</span>
										{day.weekday ? ` ${day.weekday}` : null}
									</span>
								</time>
								<RecipeThumb
									title={title}
									imageUrl={imageUrl}
									className="size-8"
									glyphSize={18}
								/>
								<span className="min-w-0 flex-1 truncate text-base font-semibold lowercase">
									{title}
								</span>
								{siteName ? (
									<span className="text-muted-foreground hidden shrink-0 text-sm md:block">
										{siteName}
									</span>
								) : null}
							</Link>
						</li>
					)
				},
			)}
		</ol>
	)
}

function RecipeTile({
	recipe,
	saved = false,
}: {
	recipe: Recipe
	// Saved from someone else, it can be taken off from its corner.
	saved?: boolean
}) {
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
				<RecipeTileFace
					title={recipe.title}
					imageUrl={recipe.imageUrl}
					detail={saved ? undefined : 'by you'}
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
