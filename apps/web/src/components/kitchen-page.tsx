import { shoppedDinners } from '@cocochef/shared/cooking/shopped-dinners'
import { useDinnerFood } from '@cocochef/shared/cooking/use-dinner-food'
import { plansSettled, useInProgress } from '@cocochef/shared/cooking/use-plans'
import {
	groceriesSettled,
	whenKitchenChanges,
} from '@cocochef/shared/groceries/in-turn'
import {
	type GroceryItem,
	useGroceryList,
} from '@cocochef/shared/groceries/use-grocery-list'
import { findInPantry } from '@cocochef/shared/pantry/foods'
import { keepsAWhile } from '@cocochef/shared/pantry/kinds'
import { staplesByShelf } from '@cocochef/shared/pantry/shelves'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import {
	packsOf,
	useKitchen,
	useSettledCount,
	type Kitchen,
	type PantryItem,
} from '@cocochef/shared/pantry/use-kitchen'
import { toLines, usePantry } from '@cocochef/shared/pantry/use-pantry'
import {
	boughtAgo,
	byShortness,
	datesOf,
	daysWord,
	getsMore,
	timelineOf,
} from '@cocochef/shared/pantry/words'
import {
	MagnifyingGlassIcon,
	Minus,
	Plus,
	ShoppingCartIcon,
	SnowflakeIcon,
	TagIcon,
	TrashIcon,
} from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'

import { BrandField, WithBrand } from '@/components/brand-field'
import { FoodPicture } from '@/components/food-picture'
import { GroceryPage } from '@/components/grocery-list'
import { ItemSheet, ItemSheetDone } from '@/components/item-sheet'
import { PageFrame } from '@/components/page-frame'
import { PendingPage } from '@/components/page-pending'
import { PantryNeed } from '@/components/pantry-need'
import { PantrySprite } from '@/components/pantry-sprite'
import { RecipeMenu, type RecipeMenuItem } from '@/components/recipe-menu'
import { AwayButton, SwipeAway } from '@/components/swipe-away'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { signInFirst } from '@/lib/auth/functions'
import { listGroceries } from '@/lib/groceries/server'
import { listPantry } from '@/lib/pantry/server'
import { cn } from '@/lib/utils/ui'

// A kitchen page's place: the item whose details are open.
export const kitchenSearch = z.object({
	item: z.string().optional(),
})

export type KitchenSearch = z.infer<typeof kitchenSearch>

// The kitchen's two pages, each a tab: the grocery list, and what is on hand.
export type KitchenView = 'groceries' | 'pantry'

const pathOf = { groceries: '/groceries', pantry: '/pantry' } as const

// What both pages read: what is in the kitchen, and the list of what it
// needs. Both are kept by an account.
export async function loadKitchen({
	location,
}: {
	location: { href: string }
}) {
	// What was just changed on another page is in what's read.
	await Promise.all([groceriesSettled(), plansSettled()])

	const [pantry, groceries] = await Promise.all([listPantry(), listGroceries()])

	if (!pantry || !groceries) throw signInFirst(location)

	return { pantry, groceries }
}

// The kitchen on its way: a line for its heading over rows of food.
export function KitchenPending({ view }: { view: KitchenView }) {
	return (
		<PendingPage title={view} className="gap-4">
			<div className="flex flex-col gap-2">
				{Array.from({ length: view === 'groceries' ? 5 : 6 }, (_, i) => (
					<Skeleton key={i} kind="line" className="h-13 w-full" />
				))}
			</div>
		</PendingPage>
	)
}

export function KitchenPage({
	view,
	loaded,
	search,
}: {
	view: KitchenView
	loaded: Awaited<ReturnType<typeof loadKitchen>>
	search: KitchenSearch
}) {
	return (
		<Pantry
			view={view}
			search={search}
			loaded={loaded.pantry}
			list={loaded.groceries}
		/>
	)
}

const emptyPreview = ['milk', 'carrots', 'bread', 'eggs', 'lemons']

// A little of what goes in a pantry, for one with nothing in it yet.
function PantryPreview() {
	return (
		<div aria-hidden className="flex items-end gap-4">
			{emptyPreview.map((food) => (
				<PantrySprite
					key={food}
					look={resolveSpriteLook(food)}
					className="size-12"
				/>
			))}
		</div>
	)
}

function Pantry({
	view,
	search,
	loaded,
	list,
}: {
	view: KitchenView
	search: KitchenSearch
	loaded: PantryItem[]
	list: GroceryItem[]
}) {
	const navigate = useNavigate()
	const router = useRouter()
	const client = useQueryClient()
	const { item: selectedId } = search
	const here = pathOf[view]
	const waiting = list.filter((line) => !line.checkedAt)

	const kitchen = useKitchen({
		saved: loaded,
		waiting,
		// Drops any read already on its way, and waits for the fresh one
		// (sync), so a change shown stays until it lands.
		refresh: async () => {
			await Promise.all([
				router.invalidate({ sync: true }),
				// What the dinners still need is told from the pantry's own query.
				client.invalidateQueries({ queryKey: ['pantry'] }),
			])
		},
	})

	useEffect(
		() => whenKitchenChanges(() => router.invalidate({ sync: true })),
		[router],
	)

	const { items, kept } = kitchen
	const selected = items.find((i) => i.id === selectedId) ?? null

	const close = () =>
		void navigate({ to: here, search: {}, resetScroll: false })

	return (
		<>
			{view === 'groceries' ? (
				<Need
					list={list}
					short={byShortness(kept).filter(
						(item) => !kitchen.isListing(item) && !kitchen.lineOf(item),
					)}
					kitchen={kitchen}
				/>
			) : items.length === 0 ? (
				<PageFrame title="pantry" end={<AddFood />}>
					<section className="flex flex-col items-center gap-4 py-10 text-center">
						<PantryPreview />
						<div className="flex flex-col gap-1">
							<h2 className="text-xl">nothing here yet</h2>
							<p className="text-muted-foreground max-w-xs text-sm font-semibold">
								recipes and groceries check here for what you already have
							</p>
						</div>
						<Link
							to="/pantry/staples"
							className={buttonVariants({ size: 'lg' })}
						>
							<Plus size={14} weight="bold" aria-hidden />
							stock up
						</Link>
					</section>
				</PageFrame>
			) : (
				<PageFrame title="pantry" end={<AddFood />}>
					<PantryShelves kitchen={kitchen} />
				</PageFrame>
			)}

			{/* An item's details open by its row: right under it on a wide
			    screen, where the pointer already is; from the bottom on a phone. */}
			{selected ? (
				<ItemSheet
					anchor={() =>
						document.querySelector(`[data-pantry="${selected.id}"]`)
					}
					title={selected.name}
					initialFocus={() =>
						document.querySelector<HTMLElement>('[data-sheet-start]')
					}
					onClose={close}
				>
					<DetailPanel
						key={selected.id}
						item={selected}
						kitchen={kitchen}
						onRemove={() => {
							// Back to the view it was removed from, so undo shows it
							// there.
							close()
							kitchen.remove(selected)
						}}
					/>
				</ItemSheet>
			) : null}
		</>
	)
}

// What the kitchen needs: the grocery list itself, to tick, change and add
// to, and under it what the pantry says is low or out that isn't on it yet. An
// empty list is left empty.
function Need({
	list,
	short,
	kitchen,
}: {
	list: GroceryItem[]
	short: PantryItem[]
	kitchen: Kitchen
}) {
	const navigate = useNavigate()
	const router = useRouter()
	const client = useQueryClient()

	const groceries = useGroceryList(list, async () => {
		await Promise.all([
			router.invalidate({ sync: true }),
			// Home and the recipe pages read the list and the pantry their own way.
			client.invalidateQueries({ queryKey: ['groceries'] }),
			client.invalidateQueries({ queryKey: ['pantry'] }),
		])
	})

	const plans = useInProgress(true).data ?? []
	const missing = useDinnerFood(plans, groceries)
	const atHome = usePantry(true).data

	// Not offered twice, when a dinner needs it too.
	const low = short.filter(
		(item) =>
			!missing.some((food) => findInPantry(food.text, [item])) &&
			!groceries.toFind.some((line) => findInPantry(line.text, [item])),
	)

	return (
		<GroceryPage
			list={groceries}
			missing={missing}
			plans={plans}
			readyAfter={() =>
				atHome ? shoppedDinners(plans, toLines(groceries.items), atHome) : []
			}
			// With nothing left to buy or to cook, home says what's next.
			onCleared={() => void navigate({ to: '/' })}
		>
			{list.length && low.length ? (
				<section
					aria-labelledby="running-low"
					className="mt-6 flex flex-col gap-3"
				>
					<h2 id="running-low" className="text-lg">
						running low at home
					</h2>
					<ToAdd
						items={low}
						// Shown on the list at the tap, not once the server has it.
						onAdd={(item) => groceries.add(item.name)}
						onRemove={kitchen.remove}
					/>
				</section>
			) : null}
		</GroceryPage>
	)
}

// Food that's low or out, as what the list could hold: a tap anywhere on it
// puts it there, and swiped left it isn't kept any more. A mouse has a cross for
// that.
function ToAdd({
	items,
	onAdd,
	onRemove,
}: {
	items: PantryItem[]
	onAdd: (item: PantryItem) => void
	onRemove: (item: PantryItem) => void
}) {
	return (
		<ul className="bg-card border-border divide-border divide-y overflow-hidden rounded-xl border">
			{items.map((item) => (
				<li key={item.id} className="relative overflow-hidden">
					<SwipeAway
						label="gone"
						onAway={() => onRemove(item)}
						className="bg-card flex items-center"
					>
						<button
							type="button"
							aria-label={`add ${item.name} to your list`}
							onClick={() => onAdd(item)}
							className="hover:bg-muted/40 flex min-h-15 min-w-0 flex-1 items-center gap-3.5 px-4 text-left transition-colors"
						>
							<Sprite item={item} className="size-10" />
							<span className="min-w-0 truncate text-lg">{item.name}</span>
							<ShortBadge item={item} />
							<Plus
								size={18}
								weight="bold"
								aria-hidden
								className="ml-auto shrink-0"
							/>
						</button>
						<AwayButton
							label={`stop suggesting ${item.name}`}
							onAway={() => onRemove(item)}
							className="mr-2"
						/>
					</SwipeAway>
				</li>
			))}
		</ul>
	)
}

// Whether it's running low or out.
function ShortBadge({ item }: { item: PantryItem }) {
	const out = item.level === 'out'

	return (
		<span
			className={cn(
				'shrink-0 rounded-md px-1.5 text-xs leading-5 font-bold',
				out ? 'bg-kitchen-tomato/15' : 'bg-kitchen-yolk/25',
			)}
		>
			{out ? 'out' : 'low'}
		</span>
	)
}

// An item's own picture.
function Sprite({ item, className }: { item: PantryItem; className?: string }) {
	return (
		<FoodPicture
			food={item.name}
			brand={item.brand}
			look={resolveSpriteLook(item.name, item.spriteKey, item.category)}
			className={cn('shrink-0 object-contain', className)}
		/>
	)
}

// What the kitchen holds, all of it as pictures: what to use first, what to get
// more of, what it isn't sure is still there, and what keeps, shelf by shelf.
// Each opens its details.
function PantryShelves({ kitchen }: { kitchen: Kitchen }) {
	const { kept, toCheck } = kitchen
	// Soonest first.
	const toUse = timelineOf(kept).flatMap((stretch) => stretch.items)
	// Staples say so on their own shelf.
	const freshShort = byShortness(kept).filter((item) => !keepsAWhile(item))

	// All under one kind of heading, so no shelf reads as part of another.
	const shelf = (label: string, items: PantryItem[]) =>
		items.length ? (
			<section key={label} aria-label={label} className="flex flex-col gap-3">
				<ShelfName>{label}</ShelfName>
				<ul className="grid grid-cols-4 gap-x-2 gap-y-4 md:grid-cols-6">
					{items.map((item) => (
						<FoodTile key={item.id} item={item} kitchen={kitchen} />
					))}
				</ul>
			</section>
		) : null

	return (
		<>
			{shelf('use up first', toUse)}
			{shelf('get more', freshShort)}
			{toCheck.length ? <NotSure items={toCheck} kitchen={kitchen} /> : null}
			{staplesByShelf(kept).map(({ label, items }) => shelf(label, items))}
		</>
	)
}

const ShelfName = ({ children }: { children: string }) => (
	<h2 className="text-muted-foreground font-sans text-sm font-semibold">
		{children}
	</h2>
)

function AddFood() {
	return (
		<Link
			to="/pantry/staples"
			search={{ find: true }}
			className={buttonVariants({ variant: 'frame', size: 'lg' })}
		>
			<Plus size={16} weight="bold" aria-hidden />
			add
		</Link>
	)
}

// One food: its picture over its name, faded once it's out, and on the picture's
// corner what's worth saying: low, out, or how long it has when that isn't long. Its details
// take it away too, for a finger.
function FoodTile({ item, kitchen }: { item: PantryItem; kitchen: Kitchen }) {
	const out = item.level === 'out'
	const listed = !!kitchen.lineOf(item)

	const note = getsMore(item)
		? out
			? 'out'
			: 'low'
		: keepsAWhile(item)
			? undefined
			: daysWord(item.daysLeft)

	// Red for today, tomorrow and out; yolk for low and the next few days.
	const tint =
		out || (!getsMore(item) && item.daysLeft <= 1)
			? 'bg-kitchen-tomato/25'
			: getsMore(item) || item.daysLeft <= 3
				? 'bg-kitchen-yolk/45'
				: 'bg-muted'

	return (
		<li className="relative">
			<Link
				to="/pantry"
				search={{ item: item.id }}
				resetScroll={false}
				data-pantry={item.id}
				aria-label={[item.name, item.brand, note, listed && 'on your list']
					.filter(Boolean)
					.join(', ')}
				className="hover:bg-muted/50 flex h-full flex-col items-center gap-1 rounded-md text-center text-sm leading-tight transition-colors"
			>
				<span className="relative">
					<Sprite
						item={item}
						className={cn('size-15', out && 'opacity-40 grayscale')}
					/>
					{note ? (
						// Paper under its tint, so the picture doesn't show through.
						<span className="bg-background absolute -top-1 -left-3 rounded-full">
							<span
								className={cn(
									'block min-w-6 rounded-full px-1.5 text-xs leading-5 font-bold whitespace-nowrap',
									tint,
								)}
							>
								{getsMore(item) || item.daysLeft <= 0
									? note
									: `${item.daysLeft}d`}
							</span>
						</span>
					) : null}
				</span>
				<span className="line-clamp-2 max-w-full">{item.name}</span>
				{listed ? (
					<ShoppingCartIcon
						size={13}
						weight="bold"
						aria-hidden
						className="text-muted-foreground"
					/>
				) : null}
			</Link>
			<AwayButton
				label={`remove ${item.name}`}
				onAway={() => kitchen.remove(item)}
				size="icon-sm"
				className="absolute top-0 right-0"
			/>
		</li>
	)
}

// Some of the kitchen's food, by name: rows in one box, a hairline between.
function Stretch({
	label,
	children,
}: {
	label: string
	children: React.ReactNode
}) {
	return (
		<section aria-label={label} className="flex flex-col gap-1">
			<ShelfName>{label}</ShelfName>
			<ul className="bg-card border-border divide-border divide-y overflow-hidden rounded-xl border">
				{children}
			</ul>
		</section>
	)
}

// Food bought for a meal whose days are up: probably eaten, maybe not. It
// is not counted on anywhere until the cook says it is still there.
function NotSure({
	items,
	kitchen,
}: {
	items: PantryItem[]
	kitchen: Kitchen
}) {
	return (
		<Stretch label="still have these?">
			{items.map((item) => (
				<li
					key={item.id}
					className="flex min-h-15 items-center gap-3 py-1.5 pr-2 pl-4"
				>
					<Sprite item={item} className="size-10 opacity-60" />
					<span className="flex min-w-0 flex-1 flex-col">
						<span className="truncate text-base">{item.name}</span>
						<span className="text-muted-foreground text-xs font-semibold">
							{boughtAgo(item.boughtDaysAgo)}
						</span>
					</span>
					<button
						type="button"
						disabled={kitchen.changing}
						onClick={() => kitchen.stillThere(item)}
						className={buttonVariants({
							variant: 'outline',
							size: 'sm',
						})}
					>
						still have it
					</button>
					<button
						type="button"
						onClick={() => kitchen.remove(item)}
						className={buttonVariants({
							variant: 'ghost',
							size: 'sm',
						})}
					>
						gone
					</button>
				</li>
			))}
		</Stretch>
	)
}

// A food up close: whether it's here, and a button to buy it. What's done to
// it now and then waits behind the "⋯".
export function DetailPanel({
	item,
	kitchen,
	onRemove,
}: {
	item: PantryItem
	kitchen: Kitchen
	onRemove: () => void
}) {
	const navigate = useNavigate()
	const [naming, setNaming] = useState(false)
	const pending = kitchen.changing || kitchen.isListing(item)
	const { counted, packs } = packsOf(item)
	const out = item.level === 'out'

	// In the freezer, the day it went in says more than the day it was bought.
	const dates = datesOf(item).filter(
		({ label }) => !item.frozenAt || label !== 'bought',
	)

	const options: RecipeMenuItem[] = [
		// Bought again before it ran low: a pack onto the count, or just fresh.
		...(getsMore(item) ? [] : packs.length ? packs : [undefined]).map(
			(pack) => ({
				key: `bought-${pack ?? 'more'}`,
				label: pack ? `bought ${pack} more` : 'bought more',
				icon: Plus,
				disabled: pending,
				onSelect: () => kitchen.restock(item, pack),
			}),
		),
		// Food bought frozen lives in the freezer already.
		...(item.frozenAt || (!out && item.category !== 'frozen')
			? [
					{
						key: 'freeze',
						label: item.frozenAt ? 'take out of freezer' : 'freeze it',
						icon: SnowflakeIcon,
						disabled: pending,
						onSelect: () => kitchen.freeze(item, !item.frozenAt),
					},
				]
			: []),
		{
			key: 'dinners',
			label: 'dinners with it',
			icon: MagnifyingGlassIcon,
			onSelect: () => void navigate({ to: '/', search: { q: item.name } }),
		},
		{
			key: 'brand',
			label: item.brand ? 'change brand' : 'set a brand',
			icon: TagIcon,
			onSelect: () => setNaming(true),
		},
		{
			key: 'remove',
			label: 'remove',
			icon: TrashIcon,
			apart: true,
			onSelect: onRemove,
		},
	]

	return (
		// Focus starts here, not on a level a stray key would change.
		<div
			data-sheet-start
			tabIndex={-1}
			className="flex flex-col gap-3.5 outline-none"
		>
			<div className="flex items-center gap-2">
				<div className="min-w-0 flex-1">
					<p className="truncate text-lg font-bold">
						<WithBrand name={item.name} brand={item.brand} />
					</p>
					<p className="text-muted-foreground text-sm">
						{dates.map(datePhrase).join(' · ')}
					</p>
				</div>
				<RecipeMenu
					items={options}
					label={`more for ${item.name}`}
					size="size-10"
				/>
			</div>
			{naming ? (
				// Kept as it's left, and folded away again.
				<div ref={focusField} onBlur={() => setNaming(false)}>
					<BrandField
						food={item.name}
						brand={item.brand}
						onBrand={(brand) => {
							kitchen.setBrand(item, brand)
							setNaming(false)
						}}
					/>
				</div>
			) : null}
			<PantryNeed
				name={item.name}
				level={item.level}
				line={kitchen.lineOf(item)}
				disabled={pending}
				onLevel={(level) => kitchen.setLevel(item, level)}
				onAdd={(text) => kitchen.list(item, text)}
				onStep={kitchen.step}
				onTakeOff={kitchen.unlist}
			>
				{counted && !getsMore(item) ? (
					<Counter
						key={item.quantity ?? 'none'}
						count={item.quantity}
						onCount={(count) => kitchen.setCount(item, count)}
					/>
				) : null}
			</PantryNeed>
			{/* A tap outside closes it; a screen reader has this. */}
			<ItemSheetDone className="sr-only">close</ItemSheetDone>
		</div>
	)
}

const focusField = (node: HTMLElement | null) =>
	node?.querySelector('input')?.focus()

// One of a food's dates, as part of a line: "bought today", "3 days left".
const datePhrase = ({ label, value }: { label: string; value: string }) =>
	label === 'keeps' && !value.startsWith('~') ? value : `${label} ${value}`

// A count for food kept one by one, if the cook keeps one.
function Counter({
	count,
	onCount,
}: {
	count: number | null
	onCount: (count: number) => void
}) {
	const { shown, step, none, most } = useSettledCount(count, onCount)

	return (
		<div className="flex min-h-11 items-center gap-1">
			<span className="text-muted-foreground flex-1 text-sm font-semibold">
				how many
			</span>
			<Button
				variant="ghost"
				size="icon"
				aria-label="one fewer"
				disabled={none}
				onClick={() => step(-1)}
			>
				<Minus weight="bold" aria-hidden />
			</Button>
			<output
				aria-label="count"
				className="min-w-8 text-center font-bold tabular-nums"
			>
				{shown ?? '–'}
			</output>
			<Button
				variant="ghost"
				size="icon"
				aria-label="one more"
				disabled={most}
				onClick={() => step(1)}
			>
				<Plus weight="bold" aria-hidden />
			</Button>
		</div>
	)
}
