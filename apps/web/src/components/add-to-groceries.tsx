import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { foodOf } from '@cocochef/shared/pantry/foods'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { useReadiness } from '@cocochef/shared/recipes/use-readiness'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	CaretRightIcon,
	CheckIcon,
	CookingPotIcon,
	ShoppingCartIcon,
} from '@phosphor-icons/react'
import { Link, useRouter, useRouterState } from '@tanstack/react-router'
import { useState } from 'react'

import { AuthDialog } from '@/components/auth-dialog'
import { CartStepper } from '@/components/cart-stepper'
import { PantrySprite } from '@/components/pantry-sprite'
import { PlusMark } from '@/components/plus-mark'
import { Button, buttonVariants } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import { useHoldSteps } from '@/lib/use-hold-steps'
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

// A row of its own, until there's width for all of them in one.
const startClassName = 'w-full @4xl:w-auto @4xl:flex-1'

type Props = {
	recipeId: string
	shop: RecipeShop
}

// What a recipe's page is for before it's cooked: to start it, which puts it on
// home, or to shop for its missing food, looked over first, which starts it too.
// Once started it says so, and what is left to buy leads, until a step is ticked
// and the shop is over.
export function AddToGroceries(props: Props) {
	return props.shop.signedOut ? <SignInToAdd /> : <Groceries {...props} />
}

function Groceries({ recipeId, shop }: Props) {
	const sheet = useReadiness(recipeId, shop)
	const { checked } = useTicks(recipeId)
	const cooking = [...checked].some((tick) => tick.startsWith('s'))

	useHoldSteps(cooking)

	if (!sheet.known) return null

	const food = shop.rows.length > 0

	return (
		<>
			<StartCooking
				going={cooking ? 'cooking' : sheet.started ? 'started' : undefined}
				onStart={sheet.start}
				onStop={sheet.stop}
			/>
			{cooking ? null : sheet.missing.length ? (
				<Button
					size="lg"
					className="flex-1"
					variant={sheet.started ? 'default' : 'outline'}
					onClick={sheet.openSheet}
				>
					<CartPlus />
					{/* As many as have no tick below, but for those on the list. */}
					{sheet.started ? (
						`add ${sheet.missing.length} ${shop.waiting ? 'more ' : ''}to groceries`
					) : (
						<>
							start shopping
							<span className="text-muted-foreground">
								· {sheet.missing.length} to buy
							</span>
						</>
					)}
				</Button>
			) : shop.waiting ? (
				<Link
					to="/groceries"
					className={buttonVariants({
						variant: 'outline',
						size: 'lg',
						className: 'flex-1',
					})}
				>
					<ShoppingCartIcon weight="bold" aria-hidden />
					on your grocery list
					<span className="text-muted-foreground">· {shop.waiting} left</span>
					<CaretRightIcon weight="bold" aria-hidden />
				</Link>
			) : food ? (
				<p className="flex min-h-11 flex-1 items-center gap-2 text-base font-semibold">
					<CheckIcon
						size={18}
						weight="bold"
						aria-hidden
						className="text-kitchen-basil"
					/>
					you have everything
				</p>
			) : null}
			<LookOver sheet={sheet} />
		</>
	)
}

// One button from first to last: it starts the recipe, then says it's going, and
// pressed again asks whether to stop.
function StartCooking({
	going,
	onStart,
	onStop,
}: {
	going: 'started' | 'cooking' | undefined
	onStart: () => Promise<void>
	onStop: () => Promise<void>
}) {
	const [asking, setAsking] = useState(false)
	// A second tap on "start" isn't one to stop.
	const [saving, setSaving] = useState(false)

	const save = (send: () => Promise<void>) => {
		setSaving(true)
		void send().finally(() => setSaving(false))
	}

	return (
		<>
			<Button
				size="xl"
				className={startClassName}
				variant={going ? 'underway' : 'default'}
				onClick={() => {
					if (saving) return

					if (going) setAsking(true)
					else save(onStart)
				}}
			>
				<CookingPotIcon
					weight={going ? 'fill' : 'bold'}
					aria-hidden
					className="size-6"
				/>
				{going ?? 'start cooking'}
			</Button>
			<Dialog open={asking} onOpenChange={setAsking}>
				<DialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>stop cooking this?</DialogTitle>
						<DialogDescription>
							it comes off home, and its groceries off your list.
							{going === 'cooking' ? ' the steps you ticked are cleared.' : ''}
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => {
								// Tapped twice as it closes, it stops once.
								if (saving) return

								setAsking(false)
								save(onStop)
							}}
						>
							stop
						</Button>
						<Button onClick={() => setAsking(false)}>keep going</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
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
							you have these. out of any?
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
							<PlusMark size="inline" />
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
function SignInToAdd() {
	const router = useRouter()
	const [open, setOpen] = useState(false)

	const pathname = useRouterState({
		select: (now) => now.location.pathname,
	})

	return (
		<>
			<Button
				size="xl"
				className={startClassName}
				onClick={() => setOpen(true)}
			>
				<CookingPotIcon weight="bold" aria-hidden className="size-6" />
				start cooking
			</Button>
			<Button
				size="lg"
				variant="outline"
				className="flex-1"
				onClick={() => setOpen(true)}
			>
				<CartPlus />
				start shopping
			</Button>
			<AuthDialog
				open={open}
				onOpenChange={setOpen}
				redirect={pathname}
				// Signed in, the page loads again as the account sees it.
				onSuccess={() => void router.invalidate()}
			/>
		</>
	)
}
