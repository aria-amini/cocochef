import { useMake } from '@cocochef/shared/cooking/use-make'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { foodOf } from '@cocochef/shared/pantry/foods'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { useReadiness } from '@cocochef/shared/recipes/use-readiness'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	CaretRightIcon,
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

// A row of its own, until there's width for both in one.
const nextClassName = 'w-full @4xl:w-auto @4xl:flex-1'

type Props = {
	recipeId: string
	shop: RecipeShop
}

// What's next for a recipe, one thing at a time: to pick it, to buy what's
// missing, then to cook it. Once it's cooking, it says so until it's done.
export function NextForRecipe(props: Props) {
	return props.shop.signedOut ? <SignInFirst /> : <Next {...props} />
}

function Next({ recipeId, shop }: Props) {
	const sheet = useReadiness(recipeId, shop)
	const { making, make } = useMake(recipeId, shop)
	const { cooking, reading } = useTicks(recipeId, shop.signedIn)

	useHoldSteps(cooking)

	if (!sheet.known || reading) return null

	if (cooking) return <Cooking onStop={sheet.stop} />

	const missing = sheet.missing.length
	const start = () => void sheet.start()

	if (!making)
		return (
			<MakeThis onClick={() => void make()}>
				{missing ? (
					<span className="font-normal">· {missing} to buy</span>
				) : null}
			</MakeThis>
		)

	if (!missing && !shop.waiting)
		return (
			<Button size="xl" className={nextClassName} onClick={start}>
				<CookingPotIcon weight="bold" aria-hidden className="size-6" />
				start cooking
			</Button>
		)

	return (
		<>
			{missing ? (
				<Button size="xl" className={nextClassName} onClick={sheet.openSheet}>
					<CartPlus />
					add {missing} {shop.waiting ? 'more ' : ''}to groceries
				</Button>
			) : (
				<Link
					to="/groceries"
					className={buttonVariants({ size: 'xl', className: nextClassName })}
				>
					<ShoppingCartIcon weight="bold" aria-hidden className="size-6" />
					{shop.waiting} left to buy
					<CaretRightIcon weight="bold" aria-hidden />
				</Link>
			)}
			<CookNow onClick={start} />
			<LookOver sheet={sheet} />
		</>
	)
}

// Picks the recipe, which is all there is to do with one only being read.
function MakeThis({
	onClick,
	children,
}: {
	onClick: () => void
	children?: React.ReactNode
}) {
	return (
		<Button size="xl" className={nextClassName} onClick={onClick}>
			<CookingPotIcon weight="bold" aria-hidden className="size-6" />
			make this
			{children}
		</Button>
	)
}

// The way past the shop, for a cook who'll make do.
function CookNow({ onClick }: { onClick: () => void }) {
	return (
		<Button
			size="lg"
			variant="ghost"
			className="w-full @4xl:w-auto"
			onClick={onClick}
		>
			cook it now
		</Button>
	)
}

// On the stove, with the way to stop, which is asked about.
function Cooking({ onStop }: { onStop: () => Promise<void> }) {
	const [asking, setAsking] = useState(false)

	return (
		<>
			<div className="bg-kitchen-yolk/40 border-kitchen-yolk flex min-h-14 w-full items-center gap-2 rounded-md border pr-2 pl-5">
				<CookingPotIcon weight="fill" aria-hidden className="size-6" />
				<p className="flex-1 text-lg font-semibold">cooking</p>
				<Button variant="ghost" onClick={() => setAsking(true)}>
					stop
				</Button>
			</div>
			<Dialog open={asking} onOpenChange={setAsking}>
				<DialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>stop cooking this?</DialogTitle>
						<DialogDescription>
							it comes off home, its groceries off your list, and what you
							ticked is cleared.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => {
								// Tapped twice as it closes, it stops once.
								if (!asking) return

								setAsking(false)
								void onStop()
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
	const router = useRouter()
	const [open, setOpen] = useState(false)

	const pathname = useRouterState({
		select: (now) => now.location.pathname,
	})

	return (
		<>
			<MakeThis onClick={() => setOpen(true)} />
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
