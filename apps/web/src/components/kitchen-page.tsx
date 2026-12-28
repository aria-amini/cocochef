import type { GroceryItem } from '@cocochef/shared/groceries/use-grocery-list'
import { categorySprites } from '@cocochef/shared/pantry/catalog'
import {
	pantryCategoryLabels,
	type PantryCategory,
} from '@cocochef/shared/pantry/model'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import { standardLook } from '@cocochef/shared/pantry/tinted-sprites'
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
	CaretDownIcon,
	CaretRightIcon,
	CheckIcon,
	JarLabelIcon,
	Minus,
	Plus,
	SnowflakeIcon,
	TrashIcon,
} from '@phosphor-icons/react'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { motion } from 'framer-motion'
import { useRef, useState } from 'react'
import { z } from 'zod'

import { BrandField, WithBrand } from '@/components/brand-field'
import { CartStepper } from '@/components/cart-stepper'
import { FoodPicture } from '@/components/food-picture'
import { GroceryList } from '@/components/grocery-list'
import { ItemSheet, ItemSheetDone } from '@/components/item-sheet'
import { PendingPage } from '@/components/page-pending'
import { PantryNeed } from '@/components/pantry-need'
import { PantrySprite } from '@/components/pantry-sprite'
import { RecipeMenu } from '@/components/recipe-menu'
import { SignUpToKeep } from '@/components/sign-up-to-keep'
import { buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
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
// needs; null for a visitor, who keeps neither until they sign up.
export async function loadKitchen() {
	const [pantry, groceries] = await Promise.all([listPantry(), listGroceries()])

	return pantry && groceries ? { pantry, groceries } : null
}

// The kitchen on its way: a line for its heading over rows of food.
export function KitchenPending({ view }: { view: KitchenView }) {
	return (
		<PendingPage className="max-w-3xl gap-4 p-6 pb-28 md:p-10">
			<div className="flex min-h-10 items-center">
				<Skeleton kind="line" className="h-5 w-32" />
			</div>
			{/* The grocery list's sort switch, held for, so the list doesn't
			    drop when it lands. */}
			{view === 'groceries' ? (
				<div className="flex min-h-9 items-center justify-center gap-6">
					<Skeleton kind="line" className="h-4 w-16" />
					<Skeleton kind="line" className="h-4 w-18" />
				</div>
			) : null}
			<div className="flex flex-col gap-2">
				{Array.from({ length: view === 'groceries' ? 5 : 6 }, (_, i) => (
					<Skeleton key={i} kind="line" className="h-13 w-full" />
				))}
			</div>
		</PendingPage>
	)
}

// A pantry and a list are kept by an account; signed out, the page says so.
export function KitchenPage({
	view,
	loaded,
	search,
}: {
	view: KitchenView
	loaded: Awaited<ReturnType<typeof loadKitchen>>
	search: KitchenSearch
}) {
	if (loaded)
		return (
			<Pantry
				view={view}
				search={search}
				loaded={loaded.pantry}
				list={loaded.groceries}
			/>
		)

	return (
		<main className="flex-1">
			<div className="flex max-w-3xl flex-col gap-6 p-6 md:p-10">
				<h1 className="sr-only">{view}</h1>
				<SignUpToKeep
					picture={<PantryPreview />}
					title="keep track of your kitchen"
					body="sign up to note what you have, so recipes and groceries know it too"
				/>
			</div>
		</main>
	)
}

const emptyPreview: PantryCategory[] = [
	'spices',
	'meat',
	'dairy',
	'vegetables',
	'fruit',
	'grains',
]

// A few of the pantry's shelves, for a pantry with nothing on them yet.
function PantryPreview() {
	return (
		<div aria-hidden className="flex gap-3">
			{emptyPreview.map((category) => (
				<PantrySprite
					key={category}
					look={standardLook({ key: categorySprites[category] })}
					className="size-10"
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
	const { item: selectedId } = search
	const here = pathOf[view]
	const waiting = list.filter((line) => !line.checkedAt)

	const kitchen = useKitchen({
		saved: loaded,
		waiting,
		// Drops any read already on its way, and waits for the fresh one
		// (sync), so a change shown stays until it lands.
		refresh: () => router.invalidate({ sync: true }),
	})

	const { items, kept } = kitchen
	const selected = items.find((i) => i.id === selectedId) ?? null

	const close = () =>
		void navigate({ to: here, search: {}, resetScroll: false })

	return (
		<main className="flex-1">
			<div className="flex max-w-3xl flex-col gap-4 p-6 pb-28 md:p-10">
				{/* The sidebar says where you are; the page opens on its own controls. */}
				<h1 className="sr-only">{view}</h1>
				{view === 'groceries' ? (
					<Need
						list={list}
						short={byShortness(kept).filter(
							(item) => !kitchen.isListing(item) && !kitchen.lineOf(item),
						)}
						kitchen={kitchen}
					/>
				) : items.length === 0 ? (
					<>
						<PantryTitle />
						<section className="border-foreground/30 flex flex-col items-center gap-4 rounded-xl border border-dashed p-10 text-center">
							<PantryPreview />
							<div className="flex flex-col gap-1">
								<p className="text-lg font-bold">nothing here yet</p>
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
					</>
				) : (
					<Timeline kitchen={kitchen} />
				)}
			</div>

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
		</main>
	)
}

// What the kitchen needs: the grocery list itself, to tick, change and add
// to, and under it what the pantry says is low or out that isn't on it yet.
function Need({
	list,
	short,
	kitchen,
}: {
	list: GroceryItem[]
	short: PantryItem[]
	kitchen: Kitchen
}) {
	return (
		<GroceryList saved={list}>
			{short.length ? (
				<section
					aria-labelledby="running-low"
					className="mt-3 flex flex-col gap-1"
				>
					<h3
						id="running-low"
						className="text-muted-foreground flex min-h-8 items-center text-sm font-bold"
					>
						running low at home
					</h3>
					<ShortList items={short} kitchen={kitchen} />
				</section>
			) : null}
		</GroceryList>
	)
}

// Food that's low or out, as rows in one box as the list's aisles are: its
// picture, name and which, then one control: a plus to put it on the list,
// or how much once it's there. In the pantry the row opens the food's
// details, which hold the other answers; on the list a menu holds them.
function ShortList({
	items,
	kitchen,
	opens = false,
}: {
	items: PantryItem[]
	kitchen: Kitchen
	opens?: boolean
}) {
	return (
		<ul className="bg-card border-border divide-border divide-y overflow-hidden rounded-xl border">
			{items.map((item) => {
				const out = item.level === 'out'
				const line = kitchen.lineOf(item)

				const body = (
					<>
						<Sprite item={item} className="size-7" />
						<span className="min-w-0 truncate text-base">{item.name}</span>
						<span
							className={cn(
								'shrink-0 rounded-md px-1.5 text-xs leading-5 font-bold',
								out ? 'bg-kitchen-tomato/15' : 'bg-kitchen-yolk/25',
							)}
						>
							{out ? 'out' : 'low'}
						</span>
					</>
				)

				return (
					<li key={item.id} className="flex min-h-13 items-center gap-1 pr-2">
						{opens ? (
							<Link
								to="/pantry"
								search={{ item: item.id }}
								resetScroll={false}
								data-pantry={item.id}
								aria-label={`${item.name}, ${out ? 'out' : 'running low'}`}
								className="hover:bg-muted/40 flex min-h-13 min-w-0 flex-1 items-center gap-3 self-stretch pl-4 transition-colors"
							>
								{body}
							</Link>
						) : (
							<span className="flex min-w-0 flex-1 items-center gap-3 pl-4">
								{body}
							</span>
						)}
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
								className="hover:bg-muted/60 border-input grid size-10 shrink-0 place-items-center rounded-md border transition-colors disabled:opacity-50"
							>
								<Plus size={16} weight="bold" aria-hidden />
							</button>
						)}
						{opens ? null : (
							<RecipeMenu
								label={`more for ${item.name}`}
								size="size-10"
								items={[
									{
										key: 'enough',
										label: 'i have enough',
										icon: CheckIcon,
										onSelect: () => kitchen.setLevel(item, 'plenty'),
									},
									{
										key: 'remove',
										label: 'don’t keep this',
										icon: TrashIcon,
										onSelect: () => kitchen.remove(item),
									},
								]}
							/>
						)}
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
			className={cn(
				'shrink-0 object-contain [image-rendering:pixelated]',
				className,
			)}
		/>
	)
}

// What the kitchen holds, as a timeline of how long it has: what to use now,
// this week and next, what it isn't sure is still there, what keeps, and
// what to get more of. Each line opens its details.
function Timeline({ kitchen }: { kitchen: Kitchen }) {
	const { kept, toCheck, remove } = kitchen
	const short = byShortness(kept)
	const stretches = timelineOf(kept)

	return (
		<>
			<PantryTitle />
			{/* What's low or out, staple or fresh, as one line up top: the
			    grocery list offers the same food, so here it waits folded
			    and the fresh food stays first on screen. */}
			{short.length ? <RunningLow items={short} kitchen={kitchen} /> : null}
			{stretches.map((stretch) => (
				<Stretch key={stretch.label} label={stretch.label}>
					{stretch.items.map((item) => (
						<FoodRow key={item.id} item={item} days onRemove={remove} />
					))}
				</Stretch>
			))}
			{toCheck.length ? <NotSure items={toCheck} kitchen={kitchen} /> : null}
			{/* No fresh food yet: where it comes from, in its place. */}
			{!stretches.length && !toCheck.length ? (
				<div className="border-foreground/30 flex items-center gap-3 rounded-xl border border-dashed p-4">
					{/* Faded, as food not yet real is drawn. */}
					<PantrySprite
						look={standardLook({ key: categorySprites.vegetables })}
						className="size-10 shrink-0 opacity-40 grayscale [image-rendering:pixelated]"
					/>
					<div className="flex flex-col gap-0.5">
						<p className="text-base font-semibold">
							no fresh food expiring soon
						</p>
						<p className="text-muted-foreground text-sm">
							produce and perishables show up here when they’re within two weeks
							of expiring
						</p>
					</div>
				</div>
			) : null}
			{/* What keeps is looked up, not used up, and set up once: it sits
			    on the shelves, one line away, and food that came some other
			    way than the list is added there too. */}
			<StaplesLink />
		</>
	)
}

// The page's name, as the grocery list and recipes have, the same gap
// above what follows as theirs: the page's rows sit a little further apart.
function PantryTitle() {
	return (
		<p className="-mb-1 flex min-h-10 items-center gap-2 text-lg font-bold">
			<JarLabelIcon size={20} weight="bold" aria-hidden />
			pantry
		</p>
	)
}

// Food that's low or out, folded to one line: a few pictures, how many,
// and how many are on the list. Opened, it's the rows themselves.
function RunningLow({
	items,
	kitchen,
}: {
	items: PantryItem[]
	kitchen: Kitchen
}) {
	const [open, setOpen] = useState(false)
	const listed = items.filter((item) => kitchen.lineOf(item)).length

	return (
		<section aria-label="running low" className="flex flex-col gap-1">
			<button
				type="button"
				aria-expanded={open}
				aria-controls="running-low-rows"
				onClick={() => setOpen((now) => !now)}
				className={cn(
					'bg-card border-border hover:bg-muted/40 flex min-h-14 items-center gap-3 border px-4 text-left transition-colors',
					open ? 'rounded-t-xl' : 'rounded-xl',
				)}
			>
				<span aria-hidden className="flex -space-x-1.5">
					{items.slice(0, 3).map((item) => (
						<Sprite key={item.id} item={item} className="size-6" />
					))}
				</span>
				<span className="flex min-w-0 flex-1 flex-col">
					<span className="text-base font-bold">
						{items.length} running low
					</span>
					{listed ? (
						<span className="text-muted-foreground text-xs font-semibold">
							{listed === items.length ? 'all' : listed} on your list
						</span>
					) : null}
				</span>
				<CaretDownIcon
					size={14}
					weight="bold"
					aria-hidden
					className={cn(
						'text-muted-foreground transition-transform',
						open && 'rotate-180',
					)}
				/>
			</button>
			{open ? (
				<div
					id="running-low-rows"
					className="-mt-1 [&>ul]:rounded-t-none [&>ul]:border-t-0"
				>
					<ShortList items={items} kitchen={kitchen} opens />
				</div>
			) : null}
		</section>
	)
}

// The way to everything kept, as a quiet link at the foot of the page,
// as a shelf's "more" is.
function StaplesLink() {
	return (
		<Link
			to="/pantry/staples"
			className="text-muted-foreground hover:text-foreground flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold transition-colors"
		>
			see all your food
			<CaretRightIcon size={12} weight="bold" aria-hidden />
		</Link>
	)
}

// One stretch of the timeline: its name, then its food in one box of rows,
// as the grocery list's aisles are.
function Stretch({
	label,
	heading: Heading = 'h2',
	children,
}: {
	label: string
	heading?: 'h2' | 'h3'
	children: React.ReactNode
}) {
	return (
		<section aria-label={label} className="flex flex-col gap-1">
			<Heading
				className={cn(
					'flex min-h-8 items-center text-sm font-bold',
					Heading === 'h2' ? 'text-muted-foreground' : 'text-foreground',
				)}
			>
				{label}
			</Heading>
			<ul className="bg-card border-border divide-border divide-y overflow-hidden rounded-xl border">
				{children}
			</ul>
		</section>
	)
}

// How long food has left, at the end of its row: plain words, with a
// tomato tint only once it's down to today or tomorrow.
function DaysLeft({ days }: { days: number }) {
	return days <= 1 ? (
		<span
			aria-hidden
			className="bg-kitchen-tomato/15 shrink-0 rounded-md px-1.5 text-xs leading-5 font-bold"
		>
			{daysWord(days)}
		</span>
	) : (
		<span
			aria-hidden
			className="text-muted-foreground shrink-0 text-xs font-semibold tabular-nums"
		>
			{daysWord(days)}
		</span>
	)
}

// How far a row slides left before letting go takes it away.
const swipeAway = 96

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
	const [swiping, setSwiping] = useState(false)
	// A swipe ends on the row it started on, which would open it too.
	const swiped = useRef(false)

	const note =
		item.quantity !== null && !getsMore(item)
			? `${item.quantity} left`
			: undefined

	return (
		<li className="relative overflow-hidden">
			{/* What letting go does, under the row as it slides. */}
			{swiping ? (
				<span
					aria-hidden
					className="bg-kitchen-tomato absolute inset-0 flex items-center justify-end gap-2 pr-5 text-sm font-bold"
				>
					<TrashIcon size={18} weight="bold" />
					gone
				</span>
			) : null}
			<motion.div
				drag="x"
				dragDirectionLock
				dragConstraints={{ left: 0, right: 0 }}
				dragElastic={{ left: 0.8, right: 0 }}
				dragSnapToOrigin
				onDragStart={() => {
					swiped.current = true
					setSwiping(true)
				}}
				onDragEnd={(_, info) => {
					setSwiping(false)

					if (info.offset.x < -swipeAway || info.velocity.x < -800)
						onRemove(item)
				}}
				onClickCapture={(event) => {
					if (!swiped.current) return

					swiped.current = false
					event.preventDefault()
					event.stopPropagation()
				}}
				// Up and down still scrolls the page.
				className="bg-card relative touch-pan-y"
			>
				<Link
					to="/pantry"
					search={{ item: item.id }}
					resetScroll={false}
					data-pantry={item.id}
					draggable={false}
					aria-label={`${item.name}${item.brand ? `, ${item.brand}` : ''}, ${leftOf(item)}${days ? `, ${daysWord(item.daysLeft)}` : ''}`}
					className="hover:bg-muted/40 flex min-h-13 items-center gap-3 px-4 transition-colors"
				>
					<Sprite item={item} className="size-7" />
					<span className="min-w-0 flex-1 truncate py-2 text-base">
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
			</motion.div>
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
					className="flex min-h-13 items-center gap-3 px-4 py-1.5"
				>
					<Sprite item={item} className="size-7 opacity-60" />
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
					className="size-7 shrink-0 object-contain [image-rendering:pixelated]"
				/>
				<p className="min-w-0 flex-1 truncate text-lg font-bold">{item.name}</p>
			</div>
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
