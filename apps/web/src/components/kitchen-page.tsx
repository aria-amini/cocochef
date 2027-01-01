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
import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import { staplesByShelf } from '@cocochef/shared/pantry/shelves'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import {
	packsOf,
	useKitchen,
	useSettledCount,
	type Kitchen,
	type PantryItem,
} from '@cocochef/shared/pantry/use-kitchen'
import {
	boughtAgo,
	byShortness,
	datesOf,
	daysWord,
	getsMore,
	leftOf,
	timelineOf,
} from '@cocochef/shared/pantry/words'
import {
	MagnifyingGlassIcon,
	Minus,
	Plus,
	ShoppingCartIcon,
	SnowflakeIcon,
	TrashIcon,
	XIcon,
} from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { z } from 'zod'

import { BrandField, WithBrand } from '@/components/brand-field'
import { CartStepper } from '@/components/cart-stepper'
import { FoodPicture } from '@/components/food-picture'
import { GroceryPage } from '@/components/grocery-list'
import { ItemSheet, ItemSheetDone } from '@/components/item-sheet'
import { PageFrame } from '@/components/page-frame'
import { PendingPage } from '@/components/page-pending'
import { PantryNeed } from '@/components/pantry-need'
import { PantrySprite } from '@/components/pantry-sprite'
import { SwipeAway } from '@/components/swipe-away'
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
					<Timeline kitchen={kitchen} />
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
					// Focus starts on done, not on a level a stray key would change.
					initialFocus={() =>
						document.querySelector<HTMLElement>('[data-sheet-done]')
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
			// With nothing left to buy, home says what's next.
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
						<Button
							variant="ghost"
							size="icon"
							className="mr-2 pointer-coarse:hidden"
							aria-label={`stop suggesting ${item.name}`}
							onClick={() => onRemove(item)}
						>
							<XIcon weight="bold" aria-hidden />
						</Button>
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

// Food that's low or out, as rows in one box as the list's aisles are: its
// picture, name and which, then one control: a plus to put it on the list,
// or how much once it's there. The row opens the food's details, which hold
// the other answers; swiped left, the food is gone.
function ShortList({
	items,
	kitchen,
}: {
	items: PantryItem[]
	kitchen: Kitchen
}) {
	return (
		<ul className="bg-card border-border divide-border divide-y overflow-hidden rounded-xl border">
			{items.map((item) => {
				const out = item.level === 'out'
				const line = kitchen.lineOf(item)

				const body = (
					<>
						<Sprite item={item} className="size-10" />
						<span className="min-w-0 truncate text-lg">{item.name}</span>
						<ShortBadge item={item} />
					</>
				)

				return (
					<li key={item.id} className="relative overflow-hidden">
						<SwipeAway
							label="gone"
							onAway={() => kitchen.remove(item)}
							className="bg-card flex min-h-15 items-center gap-1 pr-2"
						>
							<Link
								to="/pantry"
								search={{ item: item.id }}
								resetScroll={false}
								data-pantry={item.id}
								draggable={false}
								aria-label={`${item.name}, ${out ? 'out' : 'running low'}`}
								className="hover:bg-muted/40 flex min-h-15 min-w-0 flex-1 items-center gap-3.5 self-stretch pl-4 transition-colors"
							>
								{body}
							</Link>
							{line ? (
								<CartStepper
									name={item.name}
									text={line.text}
									disabled={kitchen.changing}
									onStep={(by) => kitchen.step(line, by)}
									onTakeOff={() => kitchen.unlist(line)}
								/>
							) : (
								<button
									type="button"
									aria-label={`add ${item.name} to your list`}
									disabled={kitchen.isListing(item)}
									onClick={() => kitchen.list(item)}
									className="bg-secondary text-secondary-foreground hover:bg-secondary/70 grid size-10 shrink-0 place-items-center rounded-md transition-colors disabled:opacity-50"
								>
									<Plus size={18} weight="bold" aria-hidden />
								</button>
							)}
						</SwipeAway>
					</li>
				)
			})}
		</ul>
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

// What the kitchen holds, as a timeline of how long it has: what to use now,
// this week and next, what it isn't sure is still there, what keeps, and
// what to get more of. Each line opens its details.
function Timeline({ kitchen }: { kitchen: Kitchen }) {
	const { kept, toCheck, remove } = kitchen
	const stretches = timelineOf(kept)
	const shelves = staplesByShelf(kept)
	// Staples say so on their own shelf.
	const freshShort = byShortness(kept).filter((item) => !keepsAWhile(item))

	return (
		<>
			{/* One list, soonest first: each row says how long it has. */}
			{stretches.length ? (
				<Stretch label="use up first">
					{stretches
						.flatMap((stretch) => stretch.items)
						.map((item) => (
							<FoodRow key={item.id} item={item} days onRemove={remove} />
						))}
				</Stretch>
			) : null}
			{freshShort.length ? (
				<section aria-label="get more" className="flex flex-col gap-1">
					<h2 className="text-lg">get more</h2>
					<ShortList items={freshShort} kitchen={kitchen} />
				</section>
			) : null}
			{toCheck.length ? <NotSure items={toCheck} kitchen={kitchen} /> : null}
			{/* What keeps is looked up, not used up: all of it in sight, shelf
			    by shelf, speaking up only when it's low or out. */}
			<section aria-label="staples" className="flex flex-col gap-5">
				<h2 className="text-lg">staples</h2>
				{shelves.map((shelf) => (
					<section
						key={shelf.id}
						aria-label={shelf.label}
						className="flex flex-col gap-3"
					>
						<h3 className="text-muted-foreground font-sans text-sm font-semibold">
							{shelf.label}
						</h3>
						<ul className="grid grid-cols-4 gap-x-2 gap-y-4 md:grid-cols-6">
							{shelf.items.map((item) => (
								<Staple
									key={item.id}
									item={item}
									listed={!!kitchen.lineOf(item)}
								/>
							))}
						</ul>
					</section>
				))}
				{shelves.length ? null : (
					<p className="text-muted-foreground text-sm">
						oils, rice, spices and what else keeps a while go here
					</p>
				)}
			</section>
		</>
	)
}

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

// A food that keeps: its picture over its name, faded once it's out.
function Staple({ item, listed }: { item: PantryItem; listed: boolean }) {
	const out = item.level === 'out'
	const short = getsMore(item) ? (out ? 'out' : 'low') : undefined

	return (
		<li>
			<Link
				to="/pantry"
				search={{ item: item.id }}
				resetScroll={false}
				data-pantry={item.id}
				aria-label={[item.name, item.brand, short, listed && 'on your list']
					.filter(Boolean)
					.join(', ')}
				className="hover:bg-muted/50 flex h-full flex-col items-center gap-1 rounded-md text-center text-sm leading-tight transition-colors"
			>
				<Sprite
					item={item}
					className={cn('size-15', out && 'opacity-40 grayscale')}
				/>
				<span className="line-clamp-2 max-w-full">{item.name}</span>
				{short || listed ? (
					<span
						className={cn(
							'flex items-center gap-1 text-xs font-semibold',
							out ? 'text-kitchen-tomato' : 'text-muted-foreground',
						)}
					>
						{short}
						{listed ? (
							<ShoppingCartIcon size={13} weight="bold" aria-hidden />
						) : null}
					</span>
				) : null}
			</Link>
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
			<h2 className="text-lg">{label}</h2>
			<ul className="bg-card border-border divide-border divide-y overflow-hidden rounded-xl border">
				{children}
			</ul>
		</section>
	)
}

// How long food has left, at the end of its row: plain words, in
// red only once it's down to today or tomorrow.
function DaysLeft({ days }: { days: number }) {
	return days <= 1 ? (
		<span
			aria-hidden
			className="text-kitchen-tomato shrink-0 text-sm font-semibold"
		>
			{daysWord(days)}
		</span>
	) : (
		<span
			aria-hidden
			className="text-muted-foreground shrink-0 text-sm tabular-nums"
		>
			{daysWord(days)}
		</span>
	)
}

// One food on the timeline: how long it has when that's worth saying, its
// picture and name, and how much is left when the cook keeps track. It
// opens its details; swiped left, it's gone, as the grocery list's rows
// go, and the toast brings it back.
function FoodRow({
	item,
	days = false,
	onRemove,
}: {
	item: PantryItem
	days?: boolean
	onRemove: (item: PantryItem) => void
}) {
	const note =
		item.quantity !== null && !getsMore(item)
			? `${item.quantity} left`
			: undefined

	return (
		<li className="relative overflow-hidden">
			<SwipeAway label="gone" onAway={() => onRemove(item)} className="bg-card">
				<Link
					to="/pantry"
					search={{ item: item.id }}
					resetScroll={false}
					data-pantry={item.id}
					draggable={false}
					aria-label={`${item.name}${item.brand ? `, ${item.brand}` : ''}, ${leftOf(item)}${days ? `, ${daysWord(item.daysLeft)}` : ''}`}
					className="hover:bg-muted/40 flex min-h-15 items-center gap-3.5 px-4 transition-colors"
				>
					<Sprite item={item} className="size-10" />
					<span className="min-w-0 flex-1 truncate py-2 text-lg">
						<WithBrand name={item.name} brand={item.brand} />
					</span>
					{item.frozenAt ? (
						<SnowflakeIcon
							size={16}
							weight="bold"
							aria-hidden
							className="text-muted-foreground shrink-0"
						/>
					) : null}
					{note ? (
						<span className="text-muted-foreground shrink-0 text-xs font-semibold">
							{note}
						</span>
					) : null}
					{days ? <DaysLeft days={item.daysLeft} /> : null}
				</Link>
			</SwipeAway>
		</li>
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

export function DetailPanel({
	item,
	kitchen,
	onRemove,
}: {
	item: PantryItem
	kitchen: Kitchen
	onRemove: () => void
}) {
	const pending = kitchen.changing || kitchen.isListing(item)
	const { counted, packs } = packsOf(item)

	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center gap-3">
				<FoodPicture
					food={item.name}
					brand={item.brand}
					look={resolveSpriteLook(item.name, item.spriteKey, item.category)}
					className="size-12 shrink-0 object-contain"
				/>
				<p className="min-w-0 flex-1 truncate text-lg font-bold">{item.name}</p>
			</div>
			<Link
				to="/"
				search={{ q: item.name }}
				className={buttonVariants({ variant: 'secondary' })}
			>
				<MagnifyingGlassIcon size={16} weight="bold" aria-hidden />
				dinners with it
			</Link>
			<BrandField
				food={item.name}
				brand={item.brand}
				onBrand={(brand) => kitchen.setBrand(item, brand)}
			/>
			<PantryNeed
				name={item.name}
				level={item.level}
				line={kitchen.lineOf(item)}
				disabled={pending}
				onLevel={(level) => kitchen.setLevel(item, level)}
				onAdd={(text) => kitchen.list(item, text)}
				onStep={kitchen.step}
				onTakeOff={kitchen.unlist}
			/>
			{counted && !getsMore(item) ? (
				<Counter
					key={item.quantity ?? 'none'}
					count={item.quantity}
					onCount={(count) => kitchen.setCount(item, count)}
				/>
			) : null}
			{/* Bought more: a pack's worth onto the count, or just plenty. */}
			<div className="flex flex-wrap gap-2">
				{(packs.length ? packs : [undefined]).map((pack) => (
					<button
						key={pack ?? 'more'}
						type="button"
						disabled={pending}
						onClick={() => kitchen.restock(item, pack)}
						className={buttonVariants({
							variant: 'outline',
							size: 'lg',
						})}
					>
						<Plus size={16} weight="bold" aria-hidden />
						{pack ? `bought ${pack}` : 'bought more'}
					</button>
				))}
				{/* Into the freezer, to keep for months; food bought frozen lives
				    there already. */}
				{item.frozenAt || item.category !== 'frozen' ? (
					<button
						type="button"
						disabled={pending}
						onClick={() => kitchen.freeze(item, !item.frozenAt)}
						className={buttonVariants({
							variant: 'outline',
							size: 'lg',
						})}
					>
						<SnowflakeIcon size={16} weight="bold" aria-hidden />
						{item.frozenAt ? 'take out' : 'freeze it'}
					</button>
				) : null}
			</div>
			<dl className="text-muted-foreground border-foreground/20 w-full border-t pt-3 text-xs">
				<div className="flex justify-between py-0.5">
					<dt>category</dt>
					<dd className="text-foreground font-semibold">
						{pantryCategoryLabels[item.category]}
					</dd>
				</div>
				{datesOf(item).map(({ label, value }) => (
					<div key={label} className="flex justify-between py-0.5">
						<dt>{label}</dt>
						<dd className="text-foreground font-semibold">{value}</dd>
					</div>
				))}
			</dl>
			<div className="flex w-full items-center justify-between gap-2">
				<button
					type="button"
					onClick={onRemove}
					className={buttonVariants({ variant: 'destructive' })}
				>
					<TrashIcon size={16} weight="bold" aria-hidden />
					delete
				</button>
				<ItemSheetDone data-sheet-done className={buttonVariants()}>
					done
				</ItemSheetDone>
			</div>
		</div>
	)
}

// A count for food kept one by one, if the cook keeps one.
function Counter({
	count,
	onCount,
}: {
	count: number | null
	onCount: (count: number) => void
}) {
	const { shown, step, none, most } = useSettledCount(count, onCount)

	const stepClassName =
		'border-border bg-background hover:bg-kitchen-yolk/40 flex size-11 items-center justify-center rounded-md border disabled:opacity-40'

	return (
		<div className="flex flex-col items-center gap-2">
			<div className="flex items-center gap-3">
				<button
					type="button"
					aria-label="one fewer"
					disabled={none}
					onClick={() => step(-1)}
					className={stepClassName}
				>
					<Minus size={16} weight="bold" aria-hidden />
				</button>
				<output
					aria-label="count"
					className="min-w-16 text-center font-mono text-2xl font-bold"
				>
					{shown === null ? '' : `× ${shown}`}
				</output>
				<button
					type="button"
					aria-label="one more"
					disabled={most}
					onClick={() => step(1)}
					className={stepClassName}
				>
					<Plus size={16} weight="bold" aria-hidden />
				</button>
			</div>
			{shown === null ? (
				<p className="text-muted-foreground text-xs font-semibold">
					count them, if you like
				</p>
			) : null}
		</div>
	)
}
