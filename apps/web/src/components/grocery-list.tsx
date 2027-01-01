import type { Missing } from '@cocochef/shared/cooking/use-dinner-food'
import type { Planned } from '@cocochef/shared/cooking/use-in-progress-row'
import { usePlanWrites } from '@cocochef/shared/cooking/use-plans'
import { shelved } from '@cocochef/shared/groceries/aisles'
import { shoppingUnitsFor } from '@cocochef/shared/groceries/amounts'
import {
	byRecipe,
	type GroceryItem as Item,
	type useGroceryList,
} from '@cocochef/shared/groceries/use-grocery-list'
import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import {
	ingredientItemLook,
	resolveSpriteLook,
} from '@cocochef/shared/pantry/sprites'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import {
	CookingPotIcon,
	PlusIcon,
	ShareNetworkIcon,
	TrashIcon,
} from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'
import {
	AnimatePresence,
	LayoutGroup,
	motion,
	useReducedMotion,
} from 'framer-motion'
import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { AmountBar } from '@/components/amount-bar'
import { BrandField } from '@/components/brand-field'
import { pageFromHome } from '@/components/dish-card'
import { FoodPicture } from '@/components/food-picture'
import { EditLine } from '@/components/grocery-edit-line'
import { useGroceryComposer } from '@/components/grocery-entry'
import { forSeveral, GroceryLine } from '@/components/grocery-line'
import { GrocerySharing } from '@/components/grocery-sharing'
import { ItemSheet, ItemSheetDone } from '@/components/item-sheet'
import { PageFrame } from '@/components/page-frame'
import { PantrySprite } from '@/components/pantry-sprite'
import { SortSwitch } from '@/components/sort-switch'
import { AwayButton, SwipeAway } from '@/components/swipe-away'
import { Button, buttonVariants } from '@/components/ui/button'
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useStayAwake } from '@/lib/use-stay-awake'
import { cn } from '@/lib/utils/ui'

type List = ReturnType<typeof useGroceryList>

type Props = {
	list: List
	// What the dinners in progress need that isn't on it.
	missing: readonly Missing[]
	plans: readonly Planned[]
	// The dinners that will have all their food once what's ticked is put away.
	readyAfter: () => string[]
	// Nothing left to buy, the list cleared, and no dinner to offer.
	onCleared?: () => void
	// What the kitchen adds under the list: food running out, not yet on it.
	children?: React.ReactNode
}

// The grocery list on its own page, named for how much is left, and shared from
// there.
export function GroceryPage(props: Props) {
	const { items, inCart, clearAll } = props.list
	const left = items.length - inCart.length
	const [sharing, setSharing] = useState(false)
	const [clearing, setClearing] = useState(false)

	const title = left
		? `${left} to buy`
		: inCart.length
			? 'all in the cart'
			: 'nothing to buy'

	return (
		<PageFrame
			title={title}
			// Only once there's a list to clear or share.
			end={
				items.length ? (
					<div className="flex shrink-0 items-center">
						<Button variant="frame" onClick={() => setClearing(true)}>
							clear all
						</Button>
						<Button
							variant="frame"
							size="icon"
							aria-label="share list"
							onClick={() => setSharing(true)}
						>
							<ShareNetworkIcon size={20} weight="bold" aria-hidden />
						</Button>
					</div>
				) : null
			}
		>
			<GroceryList {...props} />
			<GrocerySharing open={sharing} onOpenChange={setSharing} />
			<Dialog open={clearing} onOpenChange={setClearing}>
				<DialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>clear the whole list?</DialogTitle>
						<DialogDescription>
							{items.length === 1
								? 'the one item on it comes off'
								: `all ${items.length} items come off`}
							{inCart.length
								? ', and what you ticked won’t go in your pantry'
								: ''}
							.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<DialogClose render={<Button variant="outline" />}>
							keep it
						</DialogClose>
						<Button
							variant="destructive"
							onClick={() => {
								setClearing(false)
								clearAll()
							}}
						>
							clear all
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PageFrame>
	)
}

// The list itself: shelved by aisle in
// the order of a walk through the shop, in the shop's own rows. What is ticked
// stays where it is. A tap on an item's words changes it in place.
export function GroceryList({
	list: groceries,
	missing,
	plans,
	readyAfter,
	onCleared,
	children,
}: Props) {
	const {
		items,
		inCart,
		fresh,
		sortable,
		sorting,
		setSorting,
		check,
		add,
		addFor,
		remove,
		rename,
		brand,
		clearTicked,
	} = groceries

	const router = useRouter()

	// The item being changed in its row.
	const [editId, setEditId] = useState<string>()
	const [ending, setEnding] = useState(false)
	const [shopped, setShopped] = useState<string[]>([])
	const left = items.length - inCart.length

	async function finish() {
		const entry = () => router.state.location.state.__TSR_key
		const here = entry()

		const ready = readyAfter()

		setEnding(true)

		if (await clearTicked()) {
			setShopped(ready)

			// Left meanwhile, the cook stays where they went.
			if (!left && !ready.length && entry() === here) onCleared?.()
		}

		setEnding(false)
	}

	// Put back on the list by undo, or started or dropped since, one goes.
	const ready = plans.filter(
		(plan) =>
			shopped.includes(plan.recipeId) &&
			!plan.cooking &&
			!items.some((item) =>
				item.recipes.some((recipe) => recipe.id === plan.recipeId),
			),
	)

	const reduceMotion = useReducedMotion()
	// The item whose sheet is open, for its amount in another unit.
	const [openId, setOpenId] = useState<string>()

	const composer = useGroceryComposer(add)

	const sheetItem = items.find((item) => item.id === openId)

	const sayFor = forSeveral(items)

	const row = (item: Item) => (
		<GroceryRow
			key={item.id}
			item={item}
			// Under a recipe's own name, it's said already.
			sayFor={sayFor && (sorting === 'aisle' || item.recipes.length > 1)}
			fresh={item.id === fresh}
			editing={item.id === editId}
			onEdit={() => setEditId(item.id)}
			onEdited={() => setEditId((now) => (now === item.id ? undefined : now))}
			onChange={(text) => rename(item, text)}
			onUnits={() => setOpenId(item.id)}
			onCheck={(checked) => check(item, checked)}
			onRemove={() => {
				// Not every browser says a removed row lost the focus.
				setEditId((now) => (now === item.id ? undefined : now))
				remove(item)
			}}
		/>
	)

	const list = (
		<LayoutGroup>
			<div className="flex flex-col">
				<AnimatePresence initial={false}>
					{(sorting === 'recipe'
						? byRecipe(items)
						: shelved(items).map(({ category, items: aisle }) => ({
								key: category,
								label: pantryCategoryLabels[category],
								items: aisle,
							}))
					).map((group) => (
						<Aisle
							key={group.key}
							label={group.label}
							items={group.items}
							row={row}
						/>
					))}
				</AnimatePresence>
			</div>
		</LayoutGroup>
	)

	// Items are added down the list, at its end: the row the plus opens, or
	// the add row in its place. One place and one wording whatever the list
	// holds, so it keeps focus as the first item lands.
	const adding = (
		<>
			{composer.draft}
			{composer.open ? null : (
				<button
					type="button"
					onClick={composer.start}
					className="text-muted-foreground hover:text-foreground border-foreground/30 flex min-h-15 items-center gap-3.5 rounded-xl border border-dashed px-4 text-left text-lg transition-colors"
				>
					<span className="grid size-6 shrink-0 place-items-center">
						<PlusIcon size={20} weight="bold" aria-hidden />
					</span>
					add something
				</button>
			)}
		</>
	)

	const sheet = sheetItem ? (
		<GroceryDetails
			key={sheetItem.id}
			item={sheetItem}
			onRename={(text) => rename(sheetItem, text)}
			onBrand={(next) => brand(sheetItem, next)}
			onRemove={() => {
				setOpenId(undefined)
				remove(sheetItem)
			}}
			onClose={() => setOpenId(undefined)}
		/>
	) : null

	return (
		<div className="flex flex-col gap-3">
			<GroceryBar done={inCart.length} total={items.length} />
			<ReadyToCook dinners={ready} />
			{/* The sort switch and the aisles grow in under the title as the
			    first item, or the first for a recipe, lands, rather than dropping in. They space themselves,
			    so nothing jumps by a gap as they come. */}
			{/* The add row follows the aisles with no gap of its own: they
			    space themselves, so an empty list's add row sits as close under
			    the title as a full list's first aisle, and the first item's
			    aisle grows in above it without a jump. */}
			<div className="flex flex-col">
				<div className="flex flex-col">
					<AnimatePresence initial={false}>
						{sortable ? (
							<motion.div
								key="sort"
								initial={reduceMotion ? false : { opacity: 0, height: 0 }}
								animate={{ opacity: 1, height: 'auto' }}
								exit={{ opacity: 0, height: 0 }}
								transition={{
									duration: reduceMotion ? 0 : 0.25,
									ease: 'easeOut',
								}}
								className="overflow-hidden"
							>
								<SortSwitch sorting={sorting} onSort={setSorting} />
								<div className="h-6" />
							</motion.div>
						) : null}
					</AnimatePresence>
					{list}
				</div>
				{adding}
			</div>
			{missing.length ? (
				<MissingFood missing={missing} leads={!items.length} onAdd={addFor} />
			) : null}
			{children}
			{sheet}
			<AnimatePresence initial={false}>
				{inCart.length && !editId ? (
					<ShopBar
						key="shop"
						ticked={inCart.length}
						disabled={ending}
						onClear={() => void finish()}
					/>
				) : null}
			</AnimatePresence>
		</div>
	)
}

// What a shop just finished was for, now that its food is home: one dinner to
// start, or several to pick from at home.
function ReadyToCook({ dinners }: { dinners: readonly Planned[] }) {
	const plans = usePlanWrites()
	const [only, ...others] = dinners

	if (!only) return null

	return (
		<section
			aria-live="polite"
			className="bg-card border-border mb-3 flex flex-wrap items-center gap-3 rounded-xl border p-3"
		>
			{only.imageUrl && !others.length ? (
				<img
					src={sizedPhoto(only.imageUrl, 400)}
					alt=""
					className="size-14 shrink-0 rounded-md object-cover"
				/>
			) : null}
			<div className="min-w-40 flex-1">
				<p className="line-clamp-2 leading-tight font-bold lowercase">
					{others.length ? `${dinners.length} dinners` : only.title}
				</p>
				<p className="text-muted-foreground text-sm">
					{others.length ? 'have all their food' : 'has all its food'}
				</p>
			</div>
			{others.length ? (
				<Link to="/" className={buttonVariants({ size: 'lg' })}>
					see your dinners
				</Link>
			) : (
				<Link
					{...pageFromHome(only.recipeId)}
					className={buttonVariants({ size: 'lg' })}
					onClick={() =>
						void plans.start(only.recipeId).catch(() => {
							toast.error("couldn't save that — try again")
						})
					}
				>
					<CookingPotIcon weight="bold" aria-hidden />
					start cooking
				</Link>
			)}
		</section>
	)
}

// The rest of what the dinners in progress need, each a tap from the list.
function MissingFood({
	missing,
	leads,
	onAdd,
}: {
	missing: readonly Missing[]
	leads: boolean
	onAdd: (foods: readonly Missing[]) => void
}) {
	const lacking = missing.filter((food) => !food.covered)

	if (!lacking.length) return null

	const titles = [
		...new Set(
			lacking.flatMap((food) => food.recipes.map(({ title }) => title)),
		),
	]

	return (
		<section aria-labelledby="still-need" className="mt-3">
			<h3 id="still-need" className="line-clamp-1 text-lg lowercase">
				{titles.length === 1 ? `for ${titles[0]}` : 'for your dinners'}
			</h3>
			<ul className="mt-2 flex flex-wrap gap-2">
				{lacking.length > 1 ? (
					<li className="flex">
						<Button
							variant={leads ? 'default' : 'secondary'}
							onClick={() => onAdd(missing)}
						>
							<PlusIcon weight="bold" aria-hidden />
							add all {lacking.length}
						</Button>
					</li>
				) : null}
				{lacking.map((food) => (
					<li key={food.key} className="max-w-full">
						<Button
							variant="ghosted"
							aria-label={`add ${food.name} to your list`}
							onClick={() => onAdd([food])}
						>
							<FoodPicture
								food={food.name}
								brand={null}
								look={resolveSpriteLook(food.name)}
								className="size-6"
							/>
							<span className="truncate">
								{food.onto ? `more ${food.name}` : food.name}
							</span>
						</Button>
					</li>
				))}
			</ul>
		</section>
	)
}

// The end of a shop, once anything is in the cart: over the tab bar on a phone,
// in thumb's reach, and at the foot of the list on a desk. The screen stays lit
// while it's there, since the cook is walking the aisles.
function ShopBar({
	ticked,
	disabled,
	onClear,
}: {
	ticked: number
	disabled: boolean
	onClear: () => void
}) {
	useStayAwake()

	const reduceMotion = useReducedMotion()

	return (
		<motion.div
			initial={reduceMotion ? false : { opacity: 0, y: 16 }}
			animate={{ opacity: 1, y: 0 }}
			exit={
				reduceMotion
					? { opacity: 0, transition: { duration: 0 } }
					: { opacity: 0, y: 16 }
			}
			transition={{ duration: 0.2, ease: 'easeOut' }}
			className="bottom-fab bg-card floating sticky z-10 flex items-center gap-3 p-2 pl-4 md:bottom-4"
		>
			<p className="min-w-0 flex-1 text-sm font-semibold tabular-nums">
				{ticked} ticked
			</p>
			<Button disabled={disabled} onClick={onClear}>
				done shopping
			</Button>
		</motion.div>
	)
}

// How far the shop is, across the list's width, once anything is ticked.
function GroceryBar({ done, total }: { done: number; total: number }) {
	if (!done || !total) return null

	const filled: React.CSSProperties & Record<`--${string}`, string> = {
		'--done': `${(done / total) * 100}%`,
	}

	return (
		<span
			aria-hidden
			className="bg-foreground/10 block h-1.5 w-full overflow-hidden rounded-full"
		>
			<span
				className="bg-kitchen-basil block h-full w-(--done) rounded-full transition-all duration-300"
				style={filled}
			/>
		</span>
	)
}

// The rows of one aisle, or one recipe, under its name.
function Aisle({
	label,
	items,
	row,
}: {
	label: string
	items: Item[]
	row: (item: Item) => React.ReactNode
}) {
	const reduceMotion = useReducedMotion()

	return (
		// It comes and goes by its height as well as its look, the space under it
		// included, so what is below slides rather than jumps.
		<motion.section
			aria-label={label}
			layout="position"
			// It clips only while it grows or shrinks.
			initial={
				reduceMotion ? false : { opacity: 0, height: 0, overflow: 'hidden' }
			}
			animate={{
				opacity: 1,
				height: 'auto',
				transitionEnd: { overflow: 'visible' },
			}}
			exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
			transition={{ duration: reduceMotion ? 0 : 0.25, ease: 'easeOut' }}
		>
			<div className="pb-5">
				<h2 className="text-muted-foreground truncate text-base">{label}</h2>
				<ul className="divide-border divide-y">
					<AnimatePresence initial={false}>{items.map(row)}</AnimatePresence>
				</ul>
			</div>
		</motion.section>
	)
}

// A row on the list: its box and picture tick, and its words open it to change
// in place. Swiped left, it comes off the list, bought or not, so it never
// reaches the pantry; the toast brings it back.
function GroceryRow({
	item,
	sayFor,
	fresh,
	editing,
	onEdit,
	onEdited,
	onChange,
	onUnits,
	onCheck,
	onRemove,
}: {
	item: Item
	sayFor: boolean
	fresh: boolean
	editing: boolean
	onEdit: () => void
	onEdited: () => void
	onChange: (text: string) => void
	onUnits: () => void
	onCheck: (checked: boolean) => void
	onRemove: () => void
}) {
	const reduceMotion = useReducedMotion()

	return (
		<motion.li
			data-grocery={item.id}
			// The rows around one added or removed make room and close the gap.
			layout="position"
			initial={reduceMotion ? false : { opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, x: -24 }}
			transition={{ duration: reduceMotion ? 0 : 0.3, ease: 'easeInOut' }}
			className="relative scroll-my-6 overflow-hidden"
		>
			<SwipeAway
				label="remove"
				// Being typed in, a slide picks out words.
				disabled={editing}
				onAway={onRemove}
				className={cn(
					'bg-background transition-colors duration-700',
					fresh && 'bg-kitchen-yolk/30',
				)}
			>
				{editing ? (
					<EditLine
						item={item}
						checked={!!item.checkedAt}
						onChange={onChange}
						onUnits={onUnits}
						onCheck={onCheck}
						onRemove={onRemove}
						onDone={onEdited}
					/>
				) : (
					<div className="flex items-center gap-2">
						<div className="min-w-0 flex-1">
							<GroceryLine
								id={`tick-${item.id}`}
								item={item}
								checked={!!item.checkedAt}
								sayFor={sayFor}
								onCheck={onCheck}
								onEdit={onEdit}
							/>
						</div>
						<AwayButton label={`remove ${item.text}`} onAway={onRemove} />
					</div>
				)}
			</SwipeAway>
		</motion.li>
	)
}

// The recipes a line is for, each a way back to it.
function ForRecipes({
	recipes,
	onNavigate,
	className,
}: {
	recipes: Item['recipes']
	onNavigate?: () => void
	className?: string
}) {
	if (!recipes.length) return null

	return (
		<p className={cn('text-muted-foreground text-sm font-semibold', className)}>
			for{' '}
			{recipes.map((recipe, index) => (
				<span key={recipe.id}>
					{index ? ', ' : ''}
					<Link
						to="/recipes/$recipeId"
						params={{ recipeId: recipe.id }}
						onClick={onNavigate}
						className="hover:text-foreground underline underline-offset-2 transition-colors"
					>
						{recipe.title}
					</Link>
				</span>
			))}
		</p>
	)
}

// One item up close: its amount in a shop's units, its name, the recipe it
// is for, and deleting it. A change is kept as it closes, unless escape
// takes it back.
function GroceryDetails({
	item,
	onRename,
	onBrand,
	onRemove,
	onClose,
}: {
	item: Item
	onRename: (text: string) => void
	onBrand: (brand: string | null) => void
	onRemove: () => void
	onClose: () => void
}) {
	// Only what's changed here: a name typed in its row is saved as this opens.
	const [typed, setTyped] = useState<string>()
	const text = typed ?? item.text
	const look = text.trim() ? ingredientItemLook(text) : undefined
	const done = useRef<HTMLButtonElement>(null)

	function finish(cancelled = false) {
		const trimmed = text.trim()

		if (!cancelled && trimmed && trimmed !== item.text) onRename(trimmed)
		onClose()
	}

	return (
		<ItemSheet
			anchor={() => document.querySelector(`[data-grocery="${item.id}"]`)}
			title={item.text}
			onClose={finish}
			// A finger opens it for the amount's steps, not to type: the
			// keyboard stays down until the name is tapped.
			initialFocus={(type) => (type === 'touch' ? done.current : true)}
		>
			<ForRecipes recipes={item.recipes} onNavigate={() => finish()} />
			<div className="flex flex-col gap-2">
				<div className="flex items-center gap-3">
					<span aria-hidden className="grid size-7 shrink-0 place-items-center">
						{look ? <PantrySprite look={look} className="size-7" /> : null}
					</span>
					<Input
						aria-label="item"
						value={text}
						maxLength={200}
						onChange={(event) => setTyped(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter') finish()
						}}
					/>
				</div>
				<BrandField
					food={text}
					brand={item.brand}
					onBrand={onBrand}
					className="ml-10 w-auto"
				/>
				<AmountBar
					line={text}
					onChange={setTyped}
					units={shoppingUnitsFor(text)}
					shopping
					className="px-0 pb-0 md:pl-0"
				/>
			</div>
			<div className="flex items-center justify-between gap-2">
				<button
					type="button"
					onClick={onRemove}
					className={buttonVariants({ variant: 'destructive' })}
				>
					<TrashIcon size={16} weight="bold" aria-hidden />
					delete
				</button>
				<ItemSheetDone ref={done} className={buttonVariants()}>
					done
				</ItemSheetDone>
			</div>
		</ItemSheet>
	)
}
