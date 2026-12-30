/* oxlint-disable jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role --
   APG combobox popup: listbox/option roles on ul/li are the correct pattern;
   the options mix ways to start, recipes and actions, which no native control
   can express. */
import { Dialog } from '@base-ui/react/dialog'
import { Menu } from '@base-ui/react/menu'
import { proteinGroupOf } from '@cocochef/shared/assistant/meal-parts'
import { toBuy } from '@cocochef/shared/discover/effort-choices'
import {
	foundLimit,
	hostOf,
	optionKey,
	useFinder,
	type FilterKey,
	type FinderFilters,
	type FinderOption,
} from '@cocochef/shared/discover/use-finder'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import type { StartingPoint } from '@cocochef/shared/recipes/editing'
import {
	type RecipeSort,
	recipeSorts,
	sortNames,
} from '@cocochef/shared/recipes/loved'
import { isPastedRecipe } from '@cocochef/shared/recipes/paste'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import {
	MagnifyingGlassIcon,
	ArrowLeftIcon,
	ArrowsDownUpIcon,
	BookmarkSimpleIcon,
	CaretDownIcon,
	CheckIcon,
	SnowflakeIcon,
	ThermometerColdIcon,
	ThermometerHotIcon,
	ThermometerSimpleIcon,
	TrendUpIcon,
	ForkKnifeIcon,
	ArrowRightIcon,
	LinkSimpleIcon,
	PlusIcon,
	StarIcon,
	TimerIcon,
	UsersThreeIcon,
	XIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { CourseIcon, ProteinIcon } from '@/components/course-icon'
import { EffortIcon } from '@/components/effort-icon'
import {
	ActiveFilter,
	FilterPanel,
	partGlyphs,
} from '@/components/meal-bubbles'
import { whileLoading } from '@/components/navigation-progress'
import { FieldError } from '@/components/recipe-form'
import { RecipeRating } from '@/components/recipe-rating'
import { RecipeReader } from '@/components/recipe-reader'
import { RecipeThumb } from '@/components/recipe-thumb'
import { SiteIcon, SiteName } from '@/components/site-icon'
import { Skeleton } from '@/components/ui/skeleton'
import type { FoundRecipe, popularRecipes } from '@/lib/discover/server'
import { importRecipe } from '@/lib/import/server'
import { getRecipe } from '@/lib/recipes/server'
import { entryMemory, useEntry, useEntryState } from '@/lib/use-entry-state'
import { cn } from '@/lib/utils/ui'
import { useKeyboardInset } from '@/lib/utils/viewport'

// How far a list laid flat in a page goes on by itself before it asks.
const scrollsOnTo = 60

// The open recipe's actions: small pills, as under a recipe page's title.
const actionClassName =
	'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors disabled:opacity-50'

// Long enough to pass over a row without fetching its page.
const lookDelayMs = 350

function SectionLabel({ children }: { children: React.ReactNode }) {
	return (
		<li
			role="presentation"
			className="text-foreground px-4 pt-4 pb-1.5 text-sm font-bold"
		>
			{children}
		</li>
	)
}

// Rows in outline while recipes load: a photo, a name, and a line under it.
function LoadingRows() {
	return [0, 1, 2, 3].map((row) => (
		<li
			key={row}
			aria-hidden
			className="border-border flex items-center gap-3 border-t px-4 py-2.5 first:border-t-0 motion-safe:animate-pulse"
		>
			<span className="bg-muted size-14 shrink-0 rounded-xl" />
			<span className="flex flex-1 flex-col gap-2">
				<span className="bg-muted h-4 w-3/5 rounded-full" />
				<span className="bg-muted h-3 w-2/5 rounded-full" />
			</span>
		</li>
	))
}

function Status({ children }: { children: React.ReactNode }) {
	return (
		<li
			role="presentation"
			className="text-muted-foreground px-4 pt-4 pb-1.5 text-sm font-semibold"
		>
			{children}
		</li>
	)
}

// The one box, over the editor: a recipe found to start a new one from.
export function RecipeFinder({
	children,
	open,
	onDismiss,
	onLeave,
	defaultQuery,
	onUse,
}: {
	open: boolean
	// Closed where it stands: escape, the cross, a tap outside.
	onDismiss: () => void
	// Closed on the way somewhere else.
	onLeave: () => void
	defaultQuery: string
	// Given, a recipe picked here starts the one being written.
	onUse?: ((start: StartingPoint) => void) | undefined
	children?: React.ReactNode
}) {
	const input = useRef<HTMLInputElement>(null)

	useKeyboardInset(open)

	return (
		<Dialog.Root open={open} onOpenChange={(next) => !next && onDismiss()}>
			<Dialog.Portal>
				<Dialog.Backdrop className="bg-foreground/40 fixed inset-0 z-50" />
				<Dialog.Popup
					initialFocus={input}
					// Full screen on a phone, with the keyboard over its bottom.
					className="bg-background md:floating fixed inset-x-0 top-0 z-50 flex h-dvh flex-col overflow-hidden outline-none md:inset-auto md:top-8 md:left-1/2 md:h-[calc(100dvh-4rem)] md:w-[min(58rem,calc(100vw-4rem))] md:-translate-x-1/2"
				>
					<Dialog.Title className="sr-only">find a recipe</Dialog.Title>
					<FinderPanel
						inputRef={input}
						defaultQuery={defaultQuery}
						close={onLeave}
						onUse={onUse}
					/>
				</Dialog.Popup>
			</Dialog.Portal>
			{children}
		</Dialog.Root>
	)
}

// A search over a page: a recipe picked opens its own page, and what was asked
// is the page's to keep, so the way back finds it as it was left.
export type PageSearch = {
	words: string
	onWords: (words: string) => void
	filters: FinderFilters
	onFilters: (filters: FinderFilters) => void
	popular?: Awaited<ReturnType<typeof popularRecipes>> | undefined
	// Whether it takes the keyboard: not when come back to.
	focus: boolean
	// Off to a recipe it found, left open to come back to.
	onLeave: () => void
}

export function RecipeSearch({
	open,
	onDismiss,
	inputRef,
	search,
}: {
	open: boolean
	onDismiss: () => void
	inputRef: React.RefObject<HTMLInputElement | null>
	search: PageSearch
}) {
	const popup = useRef<HTMLDivElement>(null)

	useKeyboardInset(open)

	return (
		<Dialog.Root open={open} onOpenChange={(next) => !next && onDismiss()}>
			<Dialog.Portal>
				<Dialog.Backdrop className="bg-foreground/40 fixed inset-0 z-50" />
				<Dialog.Popup
					ref={popup}
					initialFocus={() => (search.focus ? inputRef.current : popup.current)}
					className="bg-background md:floating fixed inset-x-0 top-0 z-50 flex h-dvh flex-col overflow-hidden outline-none md:inset-auto md:top-8 md:left-1/2 md:h-[min(46rem,calc(100dvh-4rem))] md:w-[min(42rem,calc(100vw-4rem))] md:-translate-x-1/2"
				>
					<Dialog.Title className="sr-only">find a recipe</Dialog.Title>
					<FinderPanel
						inputRef={inputRef}
						defaultQuery=""
						close={search.onLeave}
						search={search}
					/>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	)
}

// How far down a list went, at each point in history.
const keptShown = entryMemory<number>()

// Where a search was scrolled to at each point in history, and for which words.
const keptScroll = entryMemory<{ words: string; top: number }>()

export function FinderPanel({
	inputRef,
	defaultQuery,
	close,
	onUse,
	search,
}: {
	inputRef: React.RefObject<HTMLInputElement | null>
	defaultQuery: string
	close: () => void
	onUse?: ((start: StartingPoint) => void) | undefined
	search?: PageSearch | undefined
}) {
	const navigate = useNavigate()
	const router = useRouter()

	const listboxId = useId()

	// Laid flat in a page, the finder comes back as it was left: its words,
	// its filters and how far down the list it had grown.
	const [ownWords, setOwnWords] = useState(defaultQuery)
	const value = search?.words ?? ownWords
	// A list with no preview beside it: a recipe picked opens its page.
	const flat = !!search
	const [lit, setLit] = useState<string>()
	// Whether the pointer chose the highlight, so it can let go when the
	// pointer leaves; one the keys chose stays put.
	const pointed = useRef(false)
	// Picking a recipe fills the box; results stay mounted for the way back.
	const [previewing, setPreviewing] = useState(false)
	const [selected, setSelected] = useState<FoundRecipe>()

	// A recipe picked is looked at in the box, the results kept behind it.
	function preview(recipe: FoundRecipe) {
		// With no preview, the row says enough: it opens the recipe itself.
		if (flat) {
			void openRecipe(recipe)

			return
		}

		setSelected(recipe)
		setLit(optionKey({ kind: 'recipe', recipe }))
		setPreviewing(true)
	}

	const backRef = useRef<HTMLButtonElement>(null)
	const previewRef = useRef<HTMLDivElement>(null)
	// A search come back to leaves the keyboard down.
	const wantsFocus = search ? search.focus : true

	useEffect(() => {
		if (previewing) {
			previewRef.current?.scrollTo({ top: 0 })
			backRef.current?.focus()
		} else if (wantsFocus) inputRef.current?.focus()
	}, [previewing, inputRef, wantsFocus])

	// How the list is ordered besides by match: the most loved or the most
	// rated first, from everywhere.
	// Parts of a meal picked in the bubbles, which narrow every list, and the
	// recipe site picked in its bubble, by name. Laid flat in a page, these are
	// the page's.
	const [ownFilters, setOwnFilters] = useState<FinderFilters>({ picks: {} })

	// The filter panel, and the kind of filter it shows.
	const [panelOpen, setPanelOpen] = useState(false)
	const [panelKey, setPanelKey] = useState<FilterKey>('type')

	const entry = useEntry()
	const [shown, setShown] = useEntryState(search && keptShown, foundLimit)

	const finder = useFinder({
		value,
		filters: search?.filters ?? ownFilters,
		setFilters: search?.onFilters ?? setOwnFilters,
		shown,
		startsOn: search?.popular,
		leastToBuy: flat,
		canWrite: !onUse,
		onShelfChange: () => router.invalidate(),
		onOpen: (id) => void go(id),
	})

	const { trimmed, url, options, sections, busy, error, lookErrors } = finder
	const { idOf, run, setError, recipeIdFor, readPage } = finder

	const groups = finder.groups.map((group) => ({
		...group,
		glyph: filterGlyphs[group.key],
		icon: optionIcon(group.key, finder.siteLinks),
	}))

	const pickedAt = options.findIndex((option) => optionKey(option) === lit)

	// Typed on, the last recipes stay, faint, until the next ones come, so the
	// list doesn't blink at each letter.
	const [held, setHeld] = useState<{ key: string; recipes: FoundRecipe[] }>({
		key: '',
		recipes: [],
	})

	if (search && !finder.loading) {
		const key = options.map(optionKey).join(' ')

		if (key !== held.key)
			setHeld({
				key,
				recipes: options.flatMap((option) =>
					option.kind === 'recipe' ? option.recipe : [],
				),
			})
	}

	const waiting = !!search && finder.loading && held.recipes.length > 0

	const active = waiting
		? -1
		: pickedAt >= 0
			? pickedAt
			: url || trimmed
				? 0
				: -1

	const current: FinderOption | undefined =
		previewing && selected
			? { kind: 'recipe', recipe: finder.rated(selected) }
			: options[active]

	// Laid flat there is no preview to fill, so nothing is read ahead.
	const lookUrl =
		!flat &&
		current?.kind === 'recipe' &&
		!current.recipe.recipeId &&
		current.recipe.url &&
		!idOf(current.recipe)
			? current.recipe.url
			: undefined

	const [looking, setLooking] = useState<string>()
	const read = useRef(readPage)
	const { setLookErrors: fail } = finder

	useEffect(() => {
		read.current = readPage
	})

	// A site page under the highlight is read in after a short pause, so the
	// preview shows its ingredients without fetching every page passed over.
	useEffect(() => {
		if (!lookUrl || lookErrors[lookUrl]) return
		let cancelled = false

		const timer = setTimeout(() => {
			setLooking(lookUrl)
			read
				.current(lookUrl)
				.catch((cause: unknown) => {
					const message =
						cause instanceof Error ? cause.message : "couldn't read that page"

					// Limits are temporary: keep Open available for an explicit retry.
					if (message.startsWith('too many imports')) {
						setError(message)

						return
					}

					fail((known) => ({ ...known, [lookUrl]: message }))
				})

				.finally(() => {
					if (!cancelled)
						setLooking((now) => (now === lookUrl ? undefined : now))
				})
		}, lookDelayMs)

		return () => {
			cancelled = true
			clearTimeout(timer)
		}
	}, [lookUrl, lookErrors, fail, setError])

	// Closed while a page was still being read, it opens nothing.
	const closed = useRef(false)

	useEffect(() => {
		closed.current = false

		return () => {
			closed.current = true
		}
	}, [])

	// The search goes along, even an empty one, so the recipe's way back
	// returns to it rather than to the shelf.
	const go = async (recipeId: string) => {
		if (closed.current) return
		close()

		// Home's own entry is left as it is: it keeps its words in memory
		// for the way back, and rewriting it would make Safari drop the
		// picture it shows of home while a swipe goes back.
		await navigate({
			to: '/recipes/$recipeId',
			params: { recipeId },
			state: url ? {} : { foundBy: trimmed },
		})
	}

	// Hands a recipe's lines to the one being written, read in first if it is
	// only a page so far, without going on the shelf.
	const useFound = (recipe: FoundRecipe) =>
		run(optionKey({ kind: 'recipe', recipe }), async () => {
			const full = await getRecipe({ data: { id: await recipeIdFor(recipe) } })

			if (closed.current) return

			if (!full) throw new Error("couldn't read this recipe")
			close()
			onUse?.({
				title: full.title,
				sourceUrl: full.sourceUrl ?? recipe.url,
				ingredients: full.ingredients,
				steps: full.steps,
			})
		})

	// The page's loading bar shows while a site's page is read in, as it does
	// for the page it opens.
	const openRecipe = (recipe: FoundRecipe) =>
		run(optionKey({ kind: 'recipe', recipe }), () => {
			const at = router.state.location.pathname

			return whileLoading(async () => {
				const id = await recipeIdFor(recipe)

				// Left for another page while it was read: it stays left.
				if (router.state.location.pathname === at) await go(id)
			})
		})

	const write = (title = '') => {
		close()
		void navigate({ to: '/recipes/new', search: title ? { title } : {} })
	}

	const writePasted = (text: string) => {
		close()
		void navigate({ to: '/recipes/new', state: { pasted: text } })
	}

	function activate(option: FinderOption) {
		if (busy) return

		switch (option.kind) {
			case 'recipe':
				return preview(option.recipe)
			case 'link': {
				const link = option.url

				if (onUse)
					return void useFound({
						title: hostOf(link),
						url: link,
						siteName: hostOf(link),
						saved: false,
						draft: false,
						ingredientMatches: [],
					})

				return void run(optionKey(option), async () => {
					const recipe = await importRecipe({ data: { url: link, keep: true } })

					toast.success(`${recipe.title} is on your shelf`)
					await go(recipe.id)
				})
			}

			case 'write':
				return write(option.title.slice(0, 120))
		}
	}

	function change(next: string) {
		if (search) search.onWords(next)
		else setOwnWords(next)
		setShown(foundLimit)
		setLit(undefined)
		setPreviewing(false)
		setError(undefined)
	}

	function handleKey(event: React.KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault()

			if (options.length === 0) return

			const next =
				event.key === 'ArrowDown'
					? (active + 1) % options.length
					: active <= 0
						? options.length - 1
						: active - 1

			const option = options[next]

			pointed.current = false

			if (option) setLit(optionKey(option))
		} else if (event.key === 'Enter' && current) {
			event.preventDefault()

			activate(current)
		}
	}

	const optionProps = (index: number, option: FinderOption) => ({
		id: `${listboxId}-${index}`,
		role: 'option' as const,
		'aria-selected': index === active,
		'aria-disabled': busy !== undefined || undefined,
		onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
		// Laid flat, a tap opens the recipe, so it starts loading at the touch,
		// as a link does; the tap a moment later finds it read. Not for a
		// button in the row, like saving: the read would be from before it,
		// and the recipe opened right after would say it is not saved.
		onPointerDown: (event: React.PointerEvent) => {
			// Nor while a save or unsave is still on its way, for the same
			// reason: the read could be from before it lands.
			if (
				busy !== undefined ||
				(event.target instanceof Element && event.target.closest('button'))
			)
				return

			const id = flat && option.kind === 'recipe' && idOf(option.recipe)

			// With the search it was found by, as the tap will send it: a
			// recipe with a public address redirects there, and the tap
			// reuses this preload's redirect, so without it the recipe's way
			// back would forget the search and go to the shelf.
			if (id)
				void router.preloadRoute({
					to: '/recipes/$recipeId',
					params: { recipeId: id },
					state: { foundBy: trimmed },
				})
		},
		// Move, not enter: a list that opens under a resting pointer must not
		// steal the highlight from the keyboard.
		onMouseMove: () => {
			pointed.current = true
			setLit(optionKey(option))
		},
		// A recipe is looked at first; saving and opening are explicit actions.
		onClick: () => {
			if (option.kind !== 'recipe') return activate(option)
			preview(option.recipe)
		},
	})

	const rowClassName = (index: number) =>
		cn(
			'border-border flex cursor-pointer items-center gap-3 border-t px-4 py-2.5 transition-colors first:border-t-0',
			index === active && 'bg-kitchen-yolk/40',
			busy !== undefined && 'cursor-default opacity-60',
		)

	// What to do with the open recipe, under its title as on its own page:
	// start the one being written from it. A page that couldn't be read
	// offers nothing.
	const actions =
		onUse &&
		current?.kind === 'recipe' &&
		!(
			current.recipe.url &&
			lookErrors[current.recipe.url] &&
			!idOf(current.recipe)
		) ? (
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					disabled={busy !== undefined}
					onClick={() => void useFound(current.recipe)}
					className={cn(
						actionClassName,
						'bg-foreground text-background hover:bg-foreground/85',
					)}
				>
					<ArrowRightIcon size={16} weight="bold" aria-hidden />
					{busy ? 'one moment…' : 'use this recipe'}
				</button>
			</div>
		) : null

	return (
		<>
			{/* Always on screen, so a recipe can be left for another search. */}
			<div className="border-border has-[input:focus-visible]:outline-kitchen-eggplant flex shrink-0 items-center gap-2.5 rounded-t-xl border-b px-4 py-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:-outline-offset-2">
				{/* While a recipe is open, the bar's icon is the way back to it. */}
				{previewing ? (
					<button
						type="button"
						ref={backRef}
						aria-label="back to results"
						onClick={() => setPreviewing(false)}
						className="hover:bg-muted -m-1.5 grid size-8 shrink-0 place-items-center rounded-md"
					>
						<ArrowLeftIcon size={20} weight="bold" aria-hidden />
					</button>
				) : url ? (
					<LinkSimpleIcon
						size={20}
						weight="bold"
						aria-hidden
						className="shrink-0"
					/>
				) : (
					<MagnifyingGlassIcon
						size={20}
						weight="bold"
						aria-hidden
						className="shrink-0"
					/>
				)}
				<input
					ref={inputRef}
					type="text"
					inputMode="search"
					role="combobox"
					aria-label="find a recipe"
					aria-expanded
					aria-controls={listboxId}
					aria-autocomplete="list"
					aria-activedescendant={
						active >= 0 ? `${listboxId}-${active}` : undefined
					}
					autoComplete="off"
					value={value}
					maxLength={2000}
					placeholder="search any recipe"
					onChange={(event) => change(event.target.value)}
					onKeyDown={handleKey}
					onPaste={(event) => {
						const text = event.clipboardData.getData('text')

						if (!isPastedRecipe(text)) return
						event.preventDefault()
						writePasted(text)
					}}
					className="placeholder:text-muted-foreground w-full min-w-0 bg-transparent text-lg font-semibold outline-none placeholder:font-normal"
				/>
				<Dialog.Close
					aria-label="cancel"
					className="text-muted-foreground hover:text-foreground hover:bg-muted -m-1.5 grid size-8 shrink-0 place-items-center rounded-md"
				>
					<XIcon size={20} weight="bold" aria-hidden />
				</Dialog.Close>
			</div>
			{!url && !previewing ? (
				// The filters and the sort share one bar: what the list holds, then
				// its order at the far end.
				<div className="border-border flex shrink-0 items-start gap-2 border-b px-4 py-2">
					<ul
						aria-label="narrow by"
						className="flex min-w-0 flex-1 gap-2 overflow-x-auto md:flex-wrap"
					>
						<li className="shrink-0">
							<FilterPanel
								groups={groups}
								open={panelOpen}
								onOpenChange={setPanelOpen}
								active={panelKey}
								onActive={(key) => {
									const group = groups.find((each) => each.key === key)

									if (group) setPanelKey(group.key)
								}}
							/>
						</li>
						{groups.map((group) =>
							group.value.length ? (
								<li key={group.key} className="shrink-0">
									<ActiveFilter
										group={group}
										onOpen={() => {
											setPanelKey(group.key)
											setPanelOpen(true)
										}}
									/>
								</li>
							) : null,
						)}
					</ul>
					{finder.searching || flat ? (
						<SortLine sort={finder.sort} onSort={finder.setSort} />
					) : null}
				</div>
			) : null}
			<div
				className={cn(
					'grid min-h-0 flex-1',
					!previewing && !flat && 'md:grid-cols-[minmax(18rem,2fr)_3fr]',
				)}
			>
				{/* Each list ends clear of the keyboard, so its last rows scroll up
				    into view. */}
				<div
					ref={(node) => {
						const last = search && keptScroll.get(entry)

						if (node && last && last.words === search.words)
							node.scrollTop = last.top
					}}
					onScroll={(event) => {
						if (search)
							keptScroll.set(entry, {
								words: search.words,
								top: event.currentTarget.scrollTop,
							})
					}}
					className={cn(
						// A grid item would grow to its longest row and push the
						// stars past the card's edge.
						'min-w-0',
						'min-h-0 overflow-y-auto pb-(--keyboard-inset)',
						previewing && 'hidden',
					)}
				>
					<ul
						id={listboxId}
						role="listbox"
						aria-label="Ways to start and recipes"
						// Laid flat, a row lit by the pointer lets go once it leaves,
						// back to the row Enter would open, if any. Beside a preview
						// the highlight stays, so the pointer can cross to it.
						onMouseLeave={() => {
							if (!flat || !pointed.current) return
							pointed.current = false
							setLit(undefined)
						}}
					>
						{waiting
							? held.recipes.map((recipe) => (
									<li
										key={recipe.recipeId ?? recipe.url}
										aria-hidden
										className={cn(
											rowClassName(-2),
											'pointer-events-none opacity-50',
										)}
									>
										<RecipeRow recipe={recipe} saved={finder.isSaved(recipe)} />
									</li>
								))
							: null}
						{finder.status && !waiting ? (
							<Status>{finder.status}</Status>
						) : null}
						{/* Before anything has come back, rows to come stand in for
						    them, so the list never sits blank. */}
						{options.length === 0 && finder.loading && !waiting ? (
							<LoadingRows />
						) : null}
						{finder.hidden ? (
							<Status>nothing here matches these filters</Status>
						) : null}
						{(waiting ? [] : sections).map(({ label, from, to }) => (
							<SectionRows
								key={label || options[from]?.kind}
								// A list alone needs no name; only side by side are lists
								// told apart.
								label={sections.length > 1 ? label : ''}
								options={options.slice(from, to)}
								from={from}
								busy={busy}
								optionProps={optionProps}
								rowClassName={rowClassName}
								isSaved={finder.isSaved}
							/>
						))}
					</ul>
					{finder.more ? (
						flat && shown < scrollsOnTo ? (
							// Laid flat in a page, the list goes on as it is scrolled,
							// for a while; then going on is a choice.
							<MoreAsScrolled onMore={() => setShown(shown + foundLimit)} />
						) : (
							<button
								type="button"
								onClick={() => setShown(shown + foundLimit)}
								className="text-muted-foreground mx-2 mb-3 min-h-11 rounded-md px-3 text-sm font-semibold underline underline-offset-4"
							>
								show more recipes
							</button>
						)
					) : null}
					{error ? (
						<div className="px-4 pb-4">
							<FieldError>{error}</FieldError>
						</div>
					) : null}
				</div>
				{/* Laid flat in a page, a recipe opens its own page, so the list
				    has no preview beside it to fill. */}
				{flat ? null : (
					<div
						className={cn(
							'border-border min-h-0 flex-col overflow-hidden',
							!previewing && 'md:flex md:border-l',
							previewing ? 'flex' : 'hidden',
						)}
					>
						{previewing && error ? (
							<div className="px-4 py-2">
								<FieldError>{error}</FieldError>
							</div>
						) : null}
						<div
							ref={previewRef}
							data-previewing={previewing || undefined}
							className="min-h-0 flex-1 overflow-y-auto pb-(--keyboard-inset)"
						>
							<Preview
								option={current}
								idOf={idOf}
								// Picking a recipe to start one from isn't shopping.
								shop={!onUse}
								actions={previewing ? actions : undefined}
								looking={
									current?.kind === 'recipe' && looking === current.recipe.url
								}
								lookError={
									current?.kind === 'recipe' && current.recipe.url
										? lookErrors[current.recipe.url]
										: undefined
								}
							/>
						</div>
					</div>
				)}
			</div>
		</>
	)
}

function SectionRows({
	label,
	options,
	from,
	busy,
	optionProps,
	rowClassName,
	isSaved,
}: {
	label: string
	options: FinderOption[]
	from: number
	busy: string | undefined
	optionProps: (index: number, option: FinderOption) => object
	rowClassName: (index: number) => string
	isSaved: (recipe: FoundRecipe) => boolean
}) {
	return (
		<>
			{label ? <SectionLabel>{label}</SectionLabel> : null}
			{options.map((option, offset) => {
				const index = from + offset

				if (option.kind === 'recipe') {
					const { recipe } = option
					const key = optionKey(option)

					return (
						<li
							key={key}
							{...optionProps(index, option)}
							className={rowClassName(index)}
						>
							<RecipeRow recipe={recipe} saved={isSaved(recipe)} />
						</li>
					)
				}

				if (option.kind === 'link')
					return (
						<li
							key="link"
							{...optionProps(index, option)}
							className={rowClassName(index)}
						>
							<span
								aria-hidden
								className="border-border bg-kitchen-basil/25 grid size-10 shrink-0 place-items-center rounded-md border"
							>
								<LinkSimpleIcon size={18} weight="bold" />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block text-sm font-semibold">
									import this recipe
								</span>
								<span className="text-muted-foreground block truncate text-xs font-semibold">
									{busy
										? 'grabbing the page — some sites make us knock twice'
										: hostOf(option.url)}
								</span>
							</span>
						</li>
					)

				if (option.kind === 'write')
					return (
						<li
							key="write"
							{...optionProps(index, option)}
							className={rowClassName(index)}
						>
							<span
								aria-hidden
								className="border-border bg-kitchen-eggplant/15 grid size-10 shrink-0 place-items-center rounded-md border"
							>
								<PlusIcon size={18} weight="bold" />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block truncate text-sm font-semibold">
									write “{option.title}”
								</span>
								<span className="text-muted-foreground block text-xs font-semibold">
									start blank
								</span>
							</span>
						</li>
					)

				return null
			})}
		</>
	)
}

// The highlighted option, up close: a recipe's ingredients, and what to do
// with it.
function Preview({
	option,
	idOf,
	shop,
	actions,
	looking,
	lookError,
}: {
	option: FinderOption | undefined
	idOf: (recipe: FoundRecipe) => string | undefined
	shop: boolean
	actions: React.ReactNode
	looking: boolean
	lookError: string | undefined
}) {
	if (!option || option.kind !== 'recipe')
		return (
			<div className="text-muted-foreground flex flex-col gap-2 p-6 text-sm font-semibold">
				{option?.kind === 'write' ? (
					<p>start a blank recipe called “{option.title}”.</p>
				) : option?.kind === 'link' ? (
					<p>import the recipe on {hostOf(option.url)} to your shelf.</p>
				) : (
					<p>
						type a dish or what you have — “chicken thighs lemon” — to find a
						recipe to save or start from.
					</p>
				)}
			</div>
		)

	const { recipe } = option
	const id = idOf(recipe)

	return (
		<RecipePreview
			// A site page keeps its address once it is brought in, so the preview
			// isn't drawn anew (and focus isn't lost) when it gets an id.
			key={recipe.url ?? id}
			recipe={recipe}
			recipeId={id}
			shop={shop}
			actions={actions}
			looking={looking}
			lookError={lookError}
		/>
	)
}

function IngredientsLoading({ label }: { label: string }) {
	return (
		<div aria-busy className="flex flex-col gap-2">
			<p className="text-muted-foreground text-sm font-semibold">{label}</p>
			<Skeleton className="h-3.5 w-4/5" />
			<Skeleton className="h-3.5 w-3/5" />
			<Skeleton className="h-3.5 w-2/3" />
			<Skeleton className="h-3.5 w-2/5" />
		</div>
	)
}

// A found recipe up close. Once it is on the shelf it reads exactly as it does
// on its own page; before that, a title and a note while it is fetched.
// A found recipe up close. Once it is on the shelf it reads exactly as it does
// on its own page; before that, a title and a note while it is fetched.
function RecipePreview({
	recipe,
	recipeId,
	shop,
	actions,
	looking,
	lookError,
}: {
	recipe: FoundRecipe
	recipeId: string | undefined
	shop: boolean
	actions: React.ReactNode
	looking: boolean
	lookError: string | undefined
}) {
	const full = useQuery({
		queryKey: ['recipe', recipeId],
		queryFn: () => getRecipe({ data: { id: recipeId ?? '' } }),
		enabled: recipeId !== undefined,
	})

	// The action a keyboard user was on while the recipe loaded. Loading swaps
	// the preview for the full reader, which draws the same actions anew, so
	// focus goes back to the one with the same name.
	const root = useRef<HTMLDivElement>(null)
	const focusedAction = useRef<string>(undefined)

	const loaded = !!full.data

	useLayoutEffect(() => {
		const name = focusedAction.current

		if (!loaded || !name || root.current?.contains(document.activeElement))
			return

		const again = [...(root.current?.querySelectorAll('button, a') ?? [])].find(
			(action) => action.textContent?.trim() === name,
		)

		if (again instanceof HTMLElement) again.focus()
	}, [loaded])

	const remember = (event: React.FocusEvent) => {
		focusedAction.current = event.target.textContent?.trim() || undefined
	}

	if (full.data)
		return (
			<div ref={root} onFocus={remember} className="p-4 md:p-6">
				<RecipeReader
					recipe={full.data}
					heading="h2"
					actions={actions ? <div className="mt-5">{actions}</div> : null}
					// Looked at from a search, a recipe can be shopped for too.
					shop={shop}
				/>
			</div>
		)

	return (
		<div ref={root} onFocus={remember} className="flex flex-col gap-3 p-4">
			<div className="flex items-start gap-3">
				{recipe.imageUrl ? (
					<img
						src={sizedPhoto(recipe.imageUrl, 400)}
						alt=""
						referrerPolicy="no-referrer"
						className="border-border size-20 shrink-0 rounded-xl border object-cover md:size-24"
					/>
				) : null}
				<div className="flex min-w-0 flex-1 flex-col gap-2">
					<h2 className="text-xl leading-tight font-bold">{recipe.title}</h2>
					{recipe.siteName || recipe.rating ? (
						<p className="text-muted-foreground flex items-center gap-1.5 text-sm font-semibold">
							{recipe.siteName ? (
								<>
									<SiteIcon url={recipe.url} />
									{recipe.siteName}
								</>
							) : null}
							{recipe.rating ? <RecipeRating rating={recipe.rating} /> : null}
						</p>
					) : null}
					{actions}
				</div>
			</div>
			{recipeId === undefined && lookError ? (
				<p className="text-muted-foreground text-sm font-semibold">
					{lookError.replace(/\.$/, '')}.{' '}
					{recipe.url ? (
						<a
							href={recipe.url}
							target="_blank"
							rel="noreferrer"
							className="hover:text-foreground underline"
						>
							see the page on {hostOf(recipe.url)}
						</a>
					) : null}
				</p>
			) : full.isError || full.isSuccess ? (
				<p role="alert" className="text-muted-foreground text-sm font-semibold">
					couldn&apos;t read this recipe — try opening it.
				</p>
			) : (
				<IngredientsLoading
					label={
						recipeId === undefined
							? looking
								? `reading the recipe from ${recipe.siteName}…`
								: 'one moment…'
							: 'reading the recipe…'
					}
				/>
			)}
		</div>
	)
}

// The end of a list that goes on: in sight, it asks for more.
function MoreAsScrolled({ onMore }: { onMore: () => void }) {
	// Watched anew after each lot, so an end still in view asks for the next.
	const watch = (node: HTMLDivElement | null) => {
		if (!node) return

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) onMore()
			},
			{ rootMargin: '400px 0px' },
		)

		observer.observe(node)

		return () => observer.disconnect()
	}

	return (
		<div
			ref={watch}
			aria-hidden
			className="text-muted-foreground px-4 pb-4 text-sm font-semibold"
		>
			more recipes…
		</div>
	)
}

// How the list is ordered, said quietly above it: "sort by" opens the
// ways to; once one is picked it says so, with a cross to go back to the
// best match.
const filterGlyphs: Record<FilterKey, React.ReactNode> = {
	type: <ForkKnifeIcon size={14} weight="bold" aria-hidden />,
	temp: <ThermometerSimpleIcon size={14} weight="bold" aria-hidden />,
	...partGlyphs,
	effort: <TimerIcon size={14} weight="bold" aria-hidden />,
	site: <LinkSimpleIcon size={14} weight="bold" aria-hidden />,
}

// Each choice's mark: a country has its flag instead.
function optionIcon(
	key: FilterKey,
	siteLinks: ReadonlyMap<string, string | undefined>,
) {
	switch (key) {
		case 'type':
			return (name: string) => <CourseIcon course={name} size={16} />
		case 'temp':
			return (name: string) =>
				name === 'frozen' ? (
					<SnowflakeIcon size={16} weight="bold" />
				) : name === 'cool' ? (
					<ThermometerColdIcon size={16} weight="bold" />
				) : (
					<ThermometerHotIcon size={16} weight="bold" />
				)
		case 'protein':
			return (name: string) => (
				<ProteinIcon protein={name} group={proteinGroupOf(name)} size={16} />
			)
		case 'effort':
			return (name: string) => <EffortIcon name={name} size={16} />
		case 'site':
			return (name: string) => <SiteIcon url={siteLinks.get(name)} />
		case 'cuisine':
		case 'flavor':
			return undefined
	}
}

function SortLine({
	sort,
	onSort,
}: {
	sort: RecipeSort | undefined
	onSort: (sort: RecipeSort | undefined) => void
}) {
	const mark = (each: RecipeSort) =>
		each === 'votes' ? (
			<UsersThreeIcon size={16} weight="bold" aria-hidden />
		) : each === 'rising' ? (
			<TrendUpIcon size={16} weight="bold" aria-hidden />
		) : (
			<StarIcon
				size={16}
				weight="fill"
				aria-hidden
				className="text-kitchen-yolk"
			/>
		)

	return (
		<div className="text-muted-foreground flex min-h-9 shrink-0 items-center gap-1 text-sm font-semibold">
			<Menu.Root>
				<Menu.Trigger
					className={cn(
						'hover:text-foreground hover:bg-muted/60 data-popup-open:bg-muted inline-flex min-h-8 items-center gap-1.5 rounded-full px-2 transition-colors',
						sort && 'text-foreground',
					)}
				>
					<ArrowsDownUpIcon size={14} weight="bold" aria-hidden />
					sort by{sort ? ` ${sortNames[sort]}` : ''}
					<CaretDownIcon size={12} weight="bold" aria-hidden />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner
						className="z-50"
						side="bottom"
						align="end"
						sideOffset={6}
					>
						<Menu.Popup className="floating bg-background w-44 py-1 outline-none">
							{recipeSorts.map((each) => (
								<Menu.Item
									key={each}
									onClick={() => onSort(each)}
									className="data-highlighted:bg-kitchen-yolk/40 flex w-full cursor-default items-center gap-3 px-3 py-2.5 text-sm font-semibold outline-none select-none"
								>
									{mark(each)}
									<span className="flex-1">{sortNames[each]}</span>
									{sort === each ? (
										<CheckIcon size={14} weight="bold" aria-hidden />
									) : null}
								</Menu.Item>
							))}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			{sort ? (
				<button
					type="button"
					aria-label="stop sorting"
					onClick={() => onSort(undefined)}
					className="hover:text-foreground hover:bg-muted grid size-8 place-items-center rounded-full transition-colors"
				>
					<XIcon size={14} weight="bold" aria-hidden />
				</button>
			) : null}
		</div>
	)
}

// A found recipe, said quietly: its picture, its name, whose it is, and one line
// of what to buy and how it was rated. A bookmark marks one already kept; keeping one
// is done on its own page.
function RecipeRow({ recipe, saved }: { recipe: FoundRecipe; saved: boolean }) {
	const { rating } = recipe
	const buy = toBuy(recipe)

	const words = [
		recipe.saved && recipe.draft && 'draft',
		buy !== undefined && (buy ? `${buy} to buy` : 'all home'),
		// Why it is here, when its name doesn't say.
		recipe.ingredientMatches.length > 0 &&
			`has ${recipe.ingredientMatches.join(', ')}`,
	]
		.filter(Boolean)
		.join(' · ')

	return (
		<>
			<RecipeThumb
				imageUrl={recipe.imageUrl}
				title={recipe.title}
				glyphSize={26}
				className={cn(
					'size-14 shrink-0 rounded-xl',
					recipe.recipeId && tileColors[tileColorFor(recipe.recipeId)],
				)}
			/>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="line-clamp-2 leading-snug font-bold wrap-anywhere lowercase">
					{recipe.title}
				</span>
				<SiteName url={recipe.url} name={recipe.siteName} />
				{words || rating ? (
					<span className="text-muted-foreground truncate text-sm font-semibold tabular-nums">
						{rating ? (
							<>
								{rating.value.toFixed(1)}{' '}
								<StarIcon
									size={12}
									weight="fill"
									aria-label="stars"
									className="mb-0.5 inline"
								/>
								{words ? ' · ' : null}
							</>
						) : null}
						{words}
					</span>
				) : null}
			</span>
			{saved ? (
				<BookmarkSimpleIcon
					size={16}
					weight="fill"
					aria-label="saved"
					className="text-kitchen-eggplant shrink-0"
				/>
			) : null}
		</>
	)
}
