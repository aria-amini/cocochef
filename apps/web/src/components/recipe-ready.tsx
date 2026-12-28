import { amountApart, stepShopping } from '@cocochef/shared/groceries/amounts'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import {
	type ReadinessState,
	useReadiness,
} from '@cocochef/shared/recipes/use-readiness'
import {
	amountShown,
	type RecipeShop,
	withAmountSaid,
} from '@cocochef/shared/recipes/use-recipe-shop'
import {
	CaretDownIcon,
	CaretRightIcon,
	CheckIcon,
	MinusIcon,
	PlusIcon,
	ShoppingCartIcon,
	XIcon,
} from '@phosphor-icons/react'
import {
	Link,
	useBlocker,
	useRouter,
	useRouterState,
} from '@tanstack/react-router'
import {
	AnimatePresence,
	LayoutGroup,
	motion,
	useReducedMotion,
} from 'framer-motion'
import {
	useEffect,
	useEffectEvent,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react'

import { AuthDialog } from '@/components/auth-dialog'
import { WithBrand } from '@/components/brand-field'
import { ItemSheet, ItemSheetDone } from '@/components/item-sheet'
import { PantrySprite } from '@/components/pantry-sprite'
import { ReadyBar } from '@/components/ready-bar'
import { Button, buttonVariants } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import { rememberAfterSignIn, takeAfterSignIn } from '@/lib/auth/after-sign-in'
import { cn } from '@/lib/utils/ui'

type Row = RecipeShop['rows'][number]

// Things said once and remembered on this device, such as the tag over the
// pill. Without storage, what's been said is kept for this visit.
const seenListeners = new Set<() => void>()

const seenThisVisit = new Set<string>()

function subscribeSeen(listener: () => void) {
	seenListeners.add(listener)

	return () => {
		seenListeners.delete(listener)
	}
}

function readSeen(key: string) {
	if (seenThisVisit.has(key)) return true

	try {
		return localStorage.getItem(key) === '1'
	} catch {
		return false
	}
}

function markSeen(key: string) {
	seenThisVisit.add(key)

	try {
		localStorage.setItem(key, '1')
	} catch {
		// Not kept past this visit.
	}

	seenListeners.forEach((listener) => listener())
}

function useSeen(key: string) {
	return useSyncExternalStore(
		subscribeSeen,
		() => readSeen(key),
		() => true,
	)
}

// The first time a recipe says what's missing, a word over its pill says
// what tapping it does. Gone at the first tap anywhere.
const hintKey = 'readiness-hint-seen'

const markHintSeen = () => markSeen(hintKey)

// Whether a recipe is ready to cook from what's home: one pill that says
// what's missing, what's on the list, or that it's ready. It shows once the
// pantry knows something; until then the recipe is just a recipe.
export function ReadinessPill({
	recipeId,
	shop,
	className,
}: {
	recipeId: string
	shop: RecipeShop
	className?: string
}) {
	const pill = useRef<HTMLButtonElement>(null)
	const [leaving, setLeaving] = useState(false)
	// A skipped staple the cook says they have, asked about before it goes
	// in the pantry.
	const [confirming, setConfirming] = useState<Row>()
	const [authOpen, setAuthOpen] = useState(false)
	const readiness = useReadiness(recipeId, shop)

	const {
		open,
		state,
		label,
		shown,
		asking,
		ready,
		toBuy,
		listed,
		inPantry,
		buying,
		amount,
		none,
		changed,
	} = readiness

	const router = useRouter()

	const pathname = useRouterState({
		select: (now) => now.location.pathname,
	})

	const settled = useRouterState({ select: (now) => now.status === 'idle' })

	const reduceMotion = useReducedMotion()
	const seen = useSeen(hintKey)

	const hint = shown && state === 'missing' && !seen

	useEffect(() => {
		if (!hint) return

		document.addEventListener('pointerdown', markHintSeen, { once: true })

		return () => document.removeEventListener('pointerdown', markHintSeen)
	}, [hint])

	// Leaving the page with changes asks first too, however it's left: back,
	// a link in the sheet, or (with the browser's own prompt) a reload.
	const blocker = useBlocker({
		shouldBlockFn: ({ current, next }) =>
			changed && current.pathname !== next.pathname,
		enableBeforeUnload: () => changed,
		withResolver: true,
	})

	function askToSignIn() {
		rememberAfterSignIn({ action: 'shop', recipeId })
		setAuthOpen(true)
	}

	// Opens the sheet a visitor asked for before signing in, once the kitchen
	// is known: on the email path once the dialog's sign-in lands, on the
	// Google path when the page loads again. Not while the page is still
	// loading: signed in, a public recipe reloads as the cook's own page, and
	// a sheet opened on the page being replaced would go with it.
	const finishShop = useEffectEvent(readiness.openSheet)

	useEffect(() => {
		if (settled && shown && takeAfterSignIn({ action: 'shop', recipeId }))
			// It syncs with session storage and the session, both outside React.
			// oxlint-disable-next-line react/set-state-in-effect
			finishShop()
	}, [settled, shown, recipeId])

	if (!shown && !asking) return null

	const stay = () => {
		setLeaving(false)
		blocker.reset?.()
	}

	const leave = () => {
		setLeaving(false)
		readiness.close()
		blocker.proceed?.()
	}

	return (
		<>
			{/* As tall as the heading's row, so the bar wrapping under it leaves
			    the heading level with the steps'. */}
			<span
				className={cn('relative inline-flex min-h-11 items-center', className)}
			>
				<button
					ref={pill}
					type="button"
					onClick={asking ? askToSignIn : readiness.openSheet}
					className={cn(
						'inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-bold transition-transform active:scale-95',
						readinessLooks[state],
					)}
				>
					<ReadinessIcon state={state} />
					{label}
				</button>
				{hint ? (
					<span
						aria-hidden
						className="bg-foreground text-background before:bg-foreground absolute right-0 bottom-full z-10 mb-2 rounded-md px-2.5 py-1.5 text-xs font-bold whitespace-nowrap before:absolute before:right-5 before:-bottom-1 before:size-2 before:rotate-45"
					>
						tap to see what's missing
					</span>
				) : null}
				{asking ? (
					<AuthDialog
						open={authOpen}
						onOpenChange={setAuthOpen}
						redirect={pathname}
						// Signed in, the page loads again as the account sees it.
						onSuccess={() => void router.invalidate()}
					/>
				) : null}
				{open ? (
					<ItemSheet
						anchor={() => pill.current}
						title={label}
						wide
						// Changes not saved are asked about before they're dropped.
						onClose={() => (changed ? setLeaving(true) : readiness.close())}
					>
						{/* One group, so a food slides from list to list. */}
						<LayoutGroup>
							{/* The sheet grows and shrinks from its foot on a phone, so all
						    of it moves as one, and a food slides within it. */}
							<motion.div
								layout="position"
								transition={{
									duration: reduceMotion ? 0 : 0.3,
									ease: 'easeInOut',
								}}
								className="flex flex-col gap-4"
							>
								<SheetHead>{label}</SheetHead>
								{toBuy.length ? (
									<ToBuy
										rows={toBuy}
										amount={amount}
										none={none}
										onStep={readiness.step}
										onHome={setConfirming}
									/>
								) : null}
								{/* The settled groups stack as one list of lines. */}
								<div className="flex flex-col">
									{listed.length ? (
										<OnTheList
											rows={listed}
											// Folded while the to-buy box shows, skipped foods
											// and all; open when it's all there is.
											folded={toBuy.length > 0}
										/>
									) : null}
									<PantryFoods
										rows={inPantry}
										open={readiness.pantryOpen}
										onOpenChange={readiness.setPantryOpen}
										onOut={readiness.ranOut}
									/>
								</div>
								{buying.length || changed ? (
									// A long list scrolls under the button, which stays in
									// reach. Its edges meet the sheet's, or the popover's on
									// a wide screen.
									<div className="bg-card sticky -bottom-8 -mx-5 -mb-8 px-5 pt-2 pb-8 md:-bottom-4 md:-mx-4 md:-mb-4 md:px-4 md:pb-4">
										<Button
											onClick={() => void readiness.save()}
											className="w-full"
										>
											{buying.length ? (
												<>
													<ShoppingCartIcon weight="bold" aria-hidden />
													add {buying.length} to list
												</>
											) : (
												'save'
											)}
										</Button>
									</div>
								) : null}
							</motion.div>
						</LayoutGroup>
						{leaving || blocker.status === 'blocked' ? (
							<LeaveDialog onStay={stay} onLeave={leave} />
						) : null}
						{confirming ? (
							<PantryConfirm
								name={confirming.name}
								onConfirm={() => {
									readiness.homeAfterAll(confirming)
									setConfirming(undefined)
								}}
								onCancel={() => setConfirming(undefined)}
							/>
						) : null}
					</ItemSheet>
				) : null}
			</span>
			{/* A line of its own, under the heading and the pill. */}
			{ready ? (
				<ReadyBar
					ready={ready}
					kind="track"
					className="mt-1 mb-1.5 basis-full"
				/>
			) : null}
		</>
	)
}

const readinessLooks: Record<ReadinessState, string> = {
	add: 'border-border border',
	missing: 'bg-kitchen-yolk',
	listed: 'border-foreground/40 border border-dashed',
	ready: 'border-border border',
}

function ReadinessIcon({ state }: { state: ReadinessState }) {
	if (state === 'ready')
		return (
			<CheckIcon
				size={14}
				weight="bold"
				aria-hidden
				className="text-kitchen-basil"
			/>
		)

	// The groceries tab's cart: it's waiting there.
	if (state === 'listed')
		return <ShoppingCartIcon size={14} weight="bold" aria-hidden />

	// What the sheet it opens does: adds them.
	return <PlusIcon size={14} weight="bold" aria-hidden />
}

// The pill's look, to be read rather than pressed: on home's recipes in progress.
export function ReadinessMark({
	state,
	label,
}: {
	state: ReadinessState
	label: string
}) {
	return (
		<span
			className={cn(
				'inline-flex min-h-7 w-fit items-center gap-1.5 rounded-md px-2 text-xs font-bold',
				readinessLooks[state],
			)}
		>
			<ReadinessIcon state={state} />
			{label}
		</span>
	)
}

// A faint sign before a food's name that it's home. One going on the list
// has its stepper instead, and one on it its amount.
const marks = {
	home: { Icon: CheckIcon, tint: 'text-kitchen-basil' },
} as const

// A food and what can be done with it. On one line, a long name ends in
// "…" rather than wrapping, so a note under it fits the row's height and
// coming or going never moves the sheet.
function FoodRow({
	row,
	mark,
	label,
	oneLine = false,
	note,
	quiet = false,
	struck = false,
	children,
}: {
	row: Row
	mark?: keyof typeof marks
	label?: React.ReactNode
	oneLine?: boolean
	// Only a row on one line has room for one.
	note?: React.ReactNode
	quiet?: boolean
	struck?: boolean
	children?: React.ReactNode
}) {
	const reduceMotion = useReducedMotion()
	const look = ingredientItemLook(row.line)
	const sign = mark ? marks[mark] : undefined

	return (
		<motion.li
			// A food said to be out slides up from the pantry into what's to buy,
			// and back down when that's taken back, as the grocery list's rows
			// do into the cart.
			layoutId={`food-${row.line}`}
			layout="position"
			// Its look changes as it moves ("i'm out" becomes a stepper), so the
			// new one leads rather than fading in over the old.
			layoutCrossfade={false}
			// It arrives whole, from where it was; it leaves by fading.
			initial={false}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0 }}
			transition={{ duration: reduceMotion ? 0 : 0.3, ease: 'easeInOut' }}
			className="flex min-h-13 items-center gap-3 py-1"
		>
			<span aria-hidden className="grid size-6 shrink-0 place-items-center">
				{look ? <PantrySprite look={look} className="size-6" /> : null}
			</span>
			<span className="flex min-w-0 flex-1 flex-col">
				{/* The sign stays beside the first line of a name that wraps. */}
				<span
					className={cn(
						'flex gap-1.5 text-base',
						(quiet || struck) && 'text-muted-foreground',
					)}
				>
					{sign ? (
						<sign.Icon
							size={12}
							weight="bold"
							aria-hidden
							className={cn('mt-1.5 shrink-0', sign.tint)}
						/>
					) : null}
					<span
						className={cn(
							oneLine && 'min-w-0 truncate',
							struck && 'decoration-foreground/40 line-through',
						)}
					>
						{label ?? row.name}
					</span>
				</span>
				{/* Snug, so a row with a note is no taller than one without. */}
				{oneLine && note ? (
					<span className="text-muted-foreground text-sm leading-4 font-semibold">
						{note}
					</span>
				) : null}
			</span>
			{children}
		</motion.li>
	)
}

// A sheet's heading, with a way out beside it: a tap outside closes it too,
// but that isn't plain to see.
export function SheetHead({ children }: { children: React.ReactNode }) {
	return (
		<div className="-my-1 flex items-center justify-between gap-2">
			<h2 className="text-lg font-bold">{children}</h2>
			<ItemSheetDone
				className={cn(
					buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
					'-mr-2',
				)}
			>
				<XIcon weight="bold" aria-hidden />
				<span className="sr-only">close</span>
			</ItemSheetDone>
		</div>
	)
}

// What's to buy, as the list lines it'll be: each food with how much, in a
// dashed box, as what isn't real yet is. Down to none, it's skipped.
function ToBuy({
	rows,
	amount,
	none,
	onStep,
	onHome,
}: {
	rows: readonly Row[]
	amount: (row: Row) => string
	none: (row: Row) => boolean
	onStep: (row: Row, by: 1 | -1) => void
	onHome: (row: Row) => void
}) {
	return (
		<ul className="divide-border border-foreground/40 divide-y rounded-xl border border-dashed px-3">
			<AnimatePresence initial={false}>
				{rows.map((row) => {
					// How far it is from what the recipe asks, in what's bought.
					const apart = none(row)
						? undefined
						: amountApart(withAmountSaid(amount(row)), withAmountSaid(row.adds))

					return (
						<FoodRow
							key={row.line}
							row={row}
							struck={none(row)}
							label={<ListLine row={row} />}
							oneLine
							// A staple not bought is most likely home: one tap says so.
							// The strike and the 0 already say it's skipped.
							note={
								none(row) && row.staple ? (
									<button
										type="button"
										onClick={() => onHome(row)}
										className="decoration-kitchen-eggplant text-foreground -my-2 block py-2 text-left underline underline-offset-4"
									>
										already have it
									</button>
								) : undefined
							}
						>
							<span className="flex shrink-0 flex-col items-center gap-0.5">
								<BuyStepper
									name={row.name}
									text={amount(row)}
									none={none(row)}
									apart={apart}
									onStep={(by) => onStep(row, by)}
								/>
								{/* Under the amount it's about: "1 extra", "½ lb short".
								    Its room is kept when there's none, so it coming or
								    going moves nothing. */}
								<span className="text-muted-foreground min-h-3 text-xs leading-3 font-semibold">
									{apart
										? `${apart.by} ${apart.more ? 'extra' : 'short'}`
										: null}
								</span>
							</span>
						</FoodRow>
					)
				})}
			</AnimatePresence>
		</ul>
	)
}

// A food to buy, as the list line adding it makes: the food and the brand
// the list or the pantry keeps for it. One on the list already for another
// recipe isn't said: adding makes the one line more.
function ListLine({ row }: { row: Row }) {
	const brand = row.elsewhere?.brand ?? row.item?.brand ?? null

	return <WithBrand name={row.name} brand={brand} />
}

// How much of a food to buy, on a yolk pill like the list's: less, the
// amount, more. Below the least is none: skipped. Away from what the recipe
// asks, its edge says which way: basil for more, tomato for short.
function BuyStepper({
	name,
	text,
	none,
	apart,
	onStep,
}: {
	name: string
	text: string
	none: boolean
	apart: { more: boolean } | undefined
	onStep: (by: 1 | -1) => void
}) {
	const said = withAmountSaid(text)
	const least = stepShopping(said, -1) === said

	return (
		<span
			// Bordered either way, so neither a skip nor a change moves it.
			className={cn(
				'flex shrink-0 items-center rounded-md border',
				none
					? 'border-border'
					: cn(
							'bg-kitchen-yolk/40',
							!apart && 'border-transparent',
							apart?.more && 'border-kitchen-basil',
							apart && !apart.more && 'border-kitchen-tomato',
						),
			)}
		>
			<button
				type="button"
				aria-label={least ? `skip ${name}` : `less ${name}`}
				disabled={none}
				onClick={() => onStep(-1)}
				className="grid size-9 place-items-center rounded-md disabled:opacity-50"
			>
				<MinusIcon size={15} weight="bold" aria-hidden />
			</button>
			<span
				aria-live="polite"
				className="min-w-16 text-center text-sm font-bold tabular-nums"
			>
				{none ? '0' : amountShown(text)}
			</span>
			<button
				type="button"
				aria-label={`more ${name}`}
				onClick={() => onStep(1)}
				className="grid size-9 place-items-center rounded-md"
			>
				<PlusIcon size={15} weight="bold" aria-hidden />
			</button>
		</span>
	)
}

// A group of the recipe's foods folded under one line, with their sprites
// beside it, so what's settled doesn't crowd what's left to do. Open, it
// shows each food.
function Fold({
	label,
	rows,
	open,
	onOpenChange,
	children,
}: {
	label: string
	rows: readonly Row[]
	open: boolean
	onOpenChange: (open: boolean) => void
	children: React.ReactNode
}) {
	const reduceMotion = useReducedMotion()
	const Caret = open ? CaretDownIcon : CaretRightIcon

	return (
		<motion.section
			layout="position"
			transition={{ duration: reduceMotion ? 0 : 0.3, ease: 'easeInOut' }}
			className="border-border border-t"
		>
			<button
				type="button"
				aria-expanded={open}
				onClick={() => onOpenChange(!open)}
				className="flex min-h-11 w-full items-center gap-2 text-left text-sm font-bold"
			>
				<Caret
					size={14}
					weight="bold"
					aria-hidden
					className="text-muted-foreground"
				/>
				<span className="flex-1">{label}</span>
				{open ? null : (
					<span aria-hidden className="flex">
						{rows.slice(0, 6).map((row) => {
							const look = ingredientItemLook(row.line)

							return look ? (
								<PantrySprite
									key={row.line}
									look={look}
									className="-ml-1.5 size-5 first:ml-0"
								/>
							) : null
						})}
					</span>
				)}
			</button>
			<AnimatePresence initial={false}>
				{open ? (
					<motion.ul
						key="rows"
						// It clips only while it opens or closes, so a food sliding
						// back in is never cut off.
						initial={
							reduceMotion
								? false
								: { height: 0, opacity: 0, overflow: 'hidden' }
						}
						animate={{
							height: 'auto',
							opacity: 1,
							transitionEnd: { overflow: 'visible' },
						}}
						exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
						transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}
						className="divide-border divide-y"
					>
						{children}
					</motion.ul>
				) : null}
			</AnimatePresence>
		</motion.section>
	)
}

// What's on the list for this recipe already, until it's put away: folded
// while there's something left to buy, open when it's all there is.
function OnTheList({
	rows,
	folded,
}: {
	rows: readonly Row[]
	folded: boolean
}) {
	const [open, setOpen] = useState(false)

	const foods = rows.map((row) => (
		<FoodRow key={row.line} row={row}>
			{/* How much, where the to-buy box has its stepper. The heading
			    already says it's on the list. */}
			<span className="text-muted-foreground shrink-0 text-sm font-bold tabular-nums">
				{amountShown(row.onList?.text ?? row.adds)}
			</span>
		</FoodRow>
	))

	const seeList = (
		<Link
			to="/groceries"
			className="decoration-kitchen-eggplant text-sm font-bold underline underline-offset-4"
		>
			see your list
		</Link>
	)

	if (folded)
		return (
			<Fold
				label={`${rows.length} on your list`}
				rows={rows}
				open={open}
				onOpenChange={setOpen}
			>
				{foods}
				<li className="pt-3 pb-4">{seeList}</li>
			</Fold>
		)

	return (
		<section className="flex flex-col gap-3 pb-4">
			<ul className="divide-border divide-y">{foods}</ul>
			<span>{seeList}</span>
		</section>
	)
}

// The recipe's foods the pantry says are home, folded under one line. Open,
// each can be said to be out, which moves it up to buy, and the pantry's
// own page is a tap away for staples kept that it doesn't know yet.
function PantryFoods({
	rows,
	open,
	onOpenChange,
	onOut,
}: {
	rows: readonly Row[]
	open: boolean
	onOpenChange: (open: boolean) => void
	onOut: (row: Row) => void
}) {
	if (!rows.length) return null

	return (
		<Fold
			label={`${rows.length} in your pantry`}
			rows={rows}
			open={open}
			onOpenChange={onOpenChange}
		>
			<AnimatePresence initial={false}>
				{rows.map((row) => (
					<FoodRow key={row.line} row={row} mark="home" quiet>
						<button
							type="button"
							aria-label={`${row.name} is out`}
							onClick={() => onOut(row)}
							className={buttonVariants({ variant: 'outline', size: 'sm' })}
						>
							i'm out
						</button>
					</FoodRow>
				))}
			</AnimatePresence>
			<li className="pt-3">
				<Link
					to="/pantry/staples"
					className="decoration-kitchen-eggplant text-sm font-bold underline underline-offset-4"
				>
					add staples
				</Link>
			</li>
		</Fold>
	)
}

// A staple said to be home, asked about first: it's rare, and it changes
// what every recipe counts as home. Saying what undoes it makes it less of
// a leap.
function PantryConfirm({
	name,
	onConfirm,
	onCancel,
}: {
	name: string
	onConfirm: () => void
	onCancel: () => void
}) {
	return (
		<Dialog open onOpenChange={(next) => !next && onCancel()}>
			<DialogContent showCloseButton={false}>
				<DialogHeader>
					<DialogTitle>put {name} in your pantry?</DialogTitle>
					<DialogDescription>
						recipes will count it as home until you say you're out.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button variant="outline" onClick={onCancel}>
						cancel
					</Button>
					<Button onClick={onConfirm}>add to pantry</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}

// Closed with changes not saved: asked before they're dropped. Staying is
// the safe answer, so it leads.
function LeaveDialog({
	onStay,
	onLeave,
}: {
	onStay: () => void
	onLeave: () => void
}) {
	return (
		<Dialog open onOpenChange={(next) => !next && onStay()}>
			<DialogContent showCloseButton={false}>
				<DialogHeader>
					<DialogTitle>discard your changes?</DialogTitle>
					<DialogDescription>
						nothing goes on your list, and your pantry stays as it was.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button variant="outline" onClick={onLeave}>
						discard
					</Button>
					<Button onClick={onStay}>keep editing</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
