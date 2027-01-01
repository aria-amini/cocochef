import { useDinner } from '@cocochef/shared/cooking/use-dinner'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { foodOf } from '@cocochef/shared/pantry/foods'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { checkableStepIndexes } from '@cocochef/shared/recipes/step-groups'
import { useReadiness } from '@cocochef/shared/recipes/use-readiness'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	CookingPotIcon,
	ShoppingCartIcon,
	StopIcon,
} from '@phosphor-icons/react'
import { motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import { createPortal } from 'react-dom'

import { CartStepper } from '@/components/cart-stepper'
import { PantrySprite } from '@/components/pantry-sprite'
import { PlusMark } from '@/components/plus-mark'
import { SignInDialog } from '@/components/sign-in-dialog'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import { useHoldSteps } from '@/lib/use-hold-steps'
import { useStayAwake } from '@/lib/use-stay-awake'
import { cn } from '@/lib/utils/ui'

// A cart with the plus that marks each food still to go in it.
function CartPlus() {
	return (
		<span aria-hidden className="relative mr-1.5 grid place-items-center">
			<ShoppingCartIcon weight="bold" className="size-5" />
			<PlusMark size="badge" className="absolute -top-1.5 -right-2" />
		</span>
	)
}

type Props = {
	recipeId: string
	shop: RecipeShop
	steps: string[]
	// Being said to be cooked.
	finishing: boolean
	// Whether any food was ticked just now.
	touched: boolean
	// Where it goes too, once it's scrolled away.
	bar: HTMLElement | null
}

// What's next for a recipe: to list its food, then to cook it, which is there
// from the start for a cook who needn't shop. While either is underway, it says
// how far along, and can be stopped.
export function NextForRecipe(props: Props) {
	return props.shop.signedOut ? <SignInFirst /> : <Next {...props} />
}

function Next({ recipeId, shop, steps, finishing, touched, bar }: Props) {
	const sheet = useReadiness(recipeId, shop)
	const { cooking, reading, checked } = useTicks(recipeId, shop.signedIn)
	const dinner = useDinner(recipeId, shop.signedIn)

	useHoldSteps(cooking)
	// Lit for as long as it's cooking, since hands are full.
	useStayAwake(cooking)

	if (!sheet.known || reading) return null

	const toDo = checkableStepIndexes(steps)

	if (cooking) {
		const underway = {
			mark: <RattlingPot />,
			doing: 'cooking',
			done: toDo.filter((index) => checked.has(`s${index}`)).length,
			all: toDo.length,
			said: 'done',
			disabled: finishing,
			onStop: () => void dinner.stop(),
		} as const

		return (
			<>
				<Underway {...underway} />
				<Bar spot={bar}>
					<Underway {...underway} />
				</Bar>
			</>
		)
	}

	const missing = sheet.missing.length

	// With what was just sent there, until the list is read again.
	const waiting =
		shop.waiting + sheet.listed.filter((row) => !row.onList).length

	const start = () => void sheet.start()

	if (waiting && dinner.planned) {
		const underway = {
			mark: <ShoppingCartIcon weight="fill" className="size-5" />,
			doing: 'shopping',
			done: sheet.listed.filter((row) => row.onList?.inCart).length,
			all: sheet.listed.length,
			said: 'got',
			onStop: () => void dinner.remove(),
		} as const

		return (
			<>
				<Underway {...underway} />
				<Bar spot={bar}>
					<Underway {...underway} note="in your dinners" />
				</Bar>
				{/* Food said to be out since, which the list hasn't got. */}
				{missing ? (
					<p className="text-muted-foreground flex min-h-11 w-full items-center justify-center gap-1.5">
						<button
							type="button"
							className="text-foreground min-h-11 font-semibold underline underline-offset-4"
							onClick={sheet.openSheet}
						>
							add {missing} more to groceries
						</button>
					</p>
				) : (
					<OrCook onClick={start} />
				)}
				<LookOver sheet={sheet} />
			</>
		)
	}

	// Offered as the page scrolls only to a cook who's making it.
	const spot = touched || dinner.planned ? bar : null

	if (!missing)
		return (
			<>
				<Button size="xl" className="w-full" onClick={start}>
					<CookingPotIcon weight="bold" aria-hidden className="size-6" />
					start cooking
				</Button>
				<Bar spot={spot}>
					<UpNext title="ready to cook" detail="you have it all">
						<Button size="lg" onClick={start}>
							start cooking
						</Button>
					</UpNext>
				</Bar>
			</>
		)

	return (
		<>
			<Button size="xl" className="w-full" onClick={sheet.openSheet}>
				<ShoppingCartIcon weight="bold" aria-hidden className="size-5" />
				add {missing} to groceries
			</Button>
			<OrCook onClick={start} />
			<Bar spot={spot}>
				<UpNext
					title={`${missing} to buy`}
					detail={
						sheet.ready
							? `you have ${sheet.ready.home} of ${sheet.ready.total}`
							: undefined
					}
				>
					<Button size="lg" onClick={sheet.openSheet}>
						add to groceries
					</Button>
				</UpNext>
			</Bar>
			<LookOver sheet={sheet} />
		</>
	)
}

// What's next, in reach wherever the cook has scrolled to.
const Bar = ({
	spot,
	children,
}: {
	spot: HTMLElement | null
	children: React.ReactNode
}) =>
	spot &&
	createPortal(
		<div
			data-slot="recipe-bar"
			className="floating bg-card animate-in slide-in-from-bottom-4 fade-in mt-6 p-3 duration-200 motion-reduce:animate-none"
		>
			{children}
		</div>,
		spot,
	)

const UpNext = ({
	title,
	detail,
	children,
}: {
	title: string
	detail: string | undefined
	children: React.ReactNode
}) => (
	<div className="flex items-center gap-2.5 pl-1">
		<p className="min-w-0 flex-1 font-semibold">
			{title}
			{detail ? (
				<span className="text-muted-foreground block text-sm font-normal">
					{detail}
				</span>
			) : null}
		</p>
		{children}
	</div>
)

// The way past the shop, for a cook who has it all or will make do.
const OrCook = ({ onClick }: { onClick: () => void }) => (
	<p className="text-muted-foreground flex min-h-11 w-full items-center justify-center gap-1.5">
		or
		<button
			type="button"
			className="text-foreground min-h-11 font-semibold underline underline-offset-4"
			onClick={onClick}
		>
			start cooking
		</button>
	</p>
)

// A shop or a cook underway: how far along it is, and the way to stop, small, as
// it's seldom wanted. Stopping a shop takes its groceries off the list and it off
// the dinners; stopping a cook keeps both, and what's ticked.
const Underway = ({
	mark,
	doing,
	done,
	all,
	said,
	note,
	disabled = false,
	onStop,
}: {
	mark: React.ReactNode
	doing: 'shopping' | 'cooking'
	done: number
	all: number
	// What each one done is.
	said: 'got' | 'done'
	note?: string
	disabled?: boolean
	onStop: () => void
}) => (
	<div className="flex w-full flex-col gap-3">
		<div className="flex items-center gap-2.5">
			<span
				aria-hidden
				className="bg-kitchen-yolk grid size-9 shrink-0 place-items-center rounded-full"
			>
				{mark}
			</span>
			<p className="min-w-0 flex-1 font-semibold">
				{doing}
				{all
					? ` · ${done === all ? `all ${said}` : `${done} of ${all} ${said}`}`
					: null}
				{note ? (
					<span className="text-muted-foreground block text-sm font-normal">
						{note}
					</span>
				) : null}
			</p>
			<Button
				size="lg"
				variant="destructive"
				aria-label={`stop ${doing}`}
				disabled={disabled}
				onClick={onStop}
			>
				<StopIcon weight="fill" aria-hidden className="size-4" />
				stop
			</Button>
		</div>
		{all ? (
			<div aria-hidden className="flex gap-1">
				{Array.from({ length: all }, (_, at) => (
					<span
						key={at}
						className={cn(
							'h-1.5 flex-1 rounded-full transition-colors',
							at < done ? 'bg-frame' : 'bg-secondary',
						)}
					/>
				))}
			</div>
		) : null}
	</div>
)

// A pot that stirs now and then.
function RattlingPot() {
	const still = useReducedMotion()

	return (
		<motion.span
			className="grid"
			animate={
				still
					? { rotate: 0, y: 0 }
					: { rotate: [0, -9, 8, -6, 4, 0], y: [0, -1, 0, -1, 0, 0] }
			}
			transition={{ duration: 0.7, repeat: Infinity, repeatDelay: 2.5 }}
		>
			<CookingPotIcon weight="fill" className="size-5" />
		</motion.span>
	)
}

// Short, as a shop's shelf has it: "shrimp", not how it's peeled.
const nameOf = (row: RecipeShop['rows'][number]) =>
	foodOf(row.line)?.name ?? row.name

// The foods about to go on the list: how much of each, any to leave off, and
// any thought to be home that isn't.
function LookOver({ sheet }: { sheet: ReturnType<typeof useReadiness> }) {
	const adding = sheet.buying.length

	return (
		<Dialog
			open={sheet.open}
			onOpenChange={(open) => {
				if (!open) sheet.close()
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>add to groceries</DialogTitle>
				</DialogHeader>
				<ul className="divide-border flex flex-col divide-y">
					{sheet.toBuy.map((row) => {
						const look = ingredientItemLook(row.line)
						const off = sheet.none(row)

						return (
							<li key={row.line} className="flex min-h-14 items-center gap-3">
								<span
									aria-hidden
									className={cn(
										'grid size-9 shrink-0 place-items-center',
										off && 'opacity-45',
									)}
								>
									{look ? (
										<PantrySprite look={look} className="size-9" />
									) : null}
								</span>
								<span
									className={cn(
										'line-clamp-2 min-w-0 flex-1 text-base',
										off && 'text-muted-foreground line-through',
									)}
								>
									{nameOf(row)}
								</span>
								{off ? (
									<Button
										variant="ghosted"
										size="sm"
										aria-label={`add ${nameOf(row)}`}
										onClick={() => sheet.step(row, 1)}
									>
										<PlusMark size="inline" />
										add
									</Button>
								) : (
									<CartStepper
										name={nameOf(row)}
										text={sheet.amount(row)}
										onStep={(by) => sheet.step(row, by)}
										onTakeOff={() => sheet.step(row, -1)}
									/>
								)}
							</li>
						)
					})}
				</ul>
				{sheet.inPantry.length ? (
					<section aria-labelledby="at-home" className="flex flex-col gap-3">
						<h3 id="at-home" className="text-base font-bold">
							{sheet.inPantry.some((row) => row.assumed)
								? 'you probably have these. out of any?'
								: 'you have these. out of any?'}
						</h3>
						<ul className="flex flex-wrap gap-2">
							{sheet.inPantry.map((row) => (
								<li key={row.line} className="max-w-full">
									<Button
										variant="ghosted"
										size="sm"
										docked
										className="max-w-full"
										aria-label={`out of ${nameOf(row)}, add it`}
										onClick={() => sheet.ranOut(row)}
									>
										<span className="truncate">{nameOf(row)}</span>
										<PlusMark size="inline" />
									</Button>
								</li>
							))}
						</ul>
					</section>
				) : null}
				{/* With all of them left off, that's kept too. */}
				<Button
					size="lg"
					disabled={!adding && !sheet.changed}
					onClick={() => void sheet.save()}
				>
					{adding || !sheet.changed ? (
						<>
							<CartPlus />
							add {adding} {adding === 1 ? 'food' : 'foods'}
						</>
					) : (
						'save'
					)}
				</Button>
			</DialogContent>
		</Dialog>
	)
}

// A visitor's way in: the list is kept by an account.
function SignInFirst() {
	const [open, setOpen] = useState(false)

	return (
		<>
			<Button size="xl" className="w-full" onClick={() => setOpen(true)}>
				<ShoppingCartIcon weight="bold" aria-hidden className="size-5" />
				add to groceries
			</Button>
			<OrCook onClick={() => setOpen(true)} />
			<SignInDialog open={open} onOpenChange={setOpen} />
		</>
	)
}
