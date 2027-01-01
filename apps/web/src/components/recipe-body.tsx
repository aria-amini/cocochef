import { useDinner } from '@cocochef/shared/cooking/use-dinner'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { ingredientViewRows } from '@cocochef/shared/recipes/ingredient-groups'
import type { IngredientCategories } from '@cocochef/shared/recipes/model'
import {
	checkableStepIndexes,
	stepRows,
} from '@cocochef/shared/recipes/step-groups'
import { useFoodMarks } from '@cocochef/shared/recipes/use-readiness'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { XIcon } from '@phosphor-icons/react'
import { LazyMotion, useReducedMotion } from 'framer-motion'
import * as m from 'framer-motion/m'
import { useId, useState } from 'react'

import { DoneCooking } from '@/components/done-cooking'
import { IngredientText } from '@/components/ingredient-text'
import { PantrySprite } from '@/components/pantry-sprite'
import { PlusMark } from '@/components/plus-mark'
import { SignInDialog } from '@/components/sign-in-dialog'
import { TickBox } from '@/components/tick-box'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils/ui'

// The rows slide only once one is ticked, so what slides them comes after the
// page.
const loadSlides = () =>
	import('@/lib/utils/slides').then((slides) => slides.default)

const sectionLabelClassName = 'text-xl'

type Food = RecipeShop['rows'][number]

// A recipe to read: its ingredients, each ticked when it's home, and its steps.
// While it's being shopped for, what's to buy comes first. Once it's cooking,
// ingredients and steps are ticked off as it goes.
export function RecipeBody({
	recipe,
	shop,
	shopFor,
	finishing,
	onFinishing,
	onTouched,
	ingredientsView,
	ingredientsAction,
}: {
	recipe: {
		id: string
		ingredients: string[]
		ingredientCategories?: IngredientCategories | undefined
		steps: string[]
	}
	// Whether the ingredients can be shopped for, as well as cooked.
	shop: boolean
	// What's here and what's to buy.
	shopFor: RecipeShop
	// Being said to be cooked, when a tick would put it back on the stove.
	finishing: boolean
	onFinishing: (finishing: boolean) => void
	// A food was said to be home, or not.
	onTouched: () => void
	// Another way to show the ingredients, in place of the list as written,
	// and a control beside their heading.
	ingredientsView?: React.ReactNode
	ingredientsAction?: React.ReactNode
}) {
	// What's here is said, unless another view of the ingredients takes their
	// place.
	const tracked = shop && !ingredientsView
	const ingredientsId = useId()

	const kitchen = useFoodMarks(recipe.id, shopFor)

	const [signingIn, setSigningIn] = useState(false)
	const [leaving, setLeaving] = useState<Food>()

	const signedIn = tracked && shopFor.signedIn
	const ticks = useTicks(recipe.id, signedIn)
	const cooking = signedIn && ticks.cooking
	const dinner = useDinner(recipe.id, signedIn)
	const still = useReducedMotion()

	// The one to do next, of those that can be ticked.
	const todo = checkableStepIndexes(recipe.steps).filter(
		(index) => !ticks.checked.has(`s${index}`),
	)

	const rows = ingredientViewRows(
		recipe.ingredients,
		false,
		recipe.ingredientCategories,
	)

	// All of a step is a target for a floury finger: ticked, it steps back, so the
	// eye finds the next one.
	const stepText = (text: string, label: string, index: number) =>
		cooking ? (
			<CookStep
				recipeId={recipe.id}
				text={text}
				label={label}
				index={index}
				current={index === todo[0]}
				disabled={finishing}
			/>
		) : (
			<p className="flex min-h-11 items-start gap-3 py-2.5">
				<span className="text-muted-foreground mt-1 w-5 shrink-0 text-sm font-semibold tabular-nums">
					{label}
				</span>
				<span className="text-base leading-relaxed">
					<StepText text={text} />
				</span>
			</p>
		)

	// The ingredients have two sets of ticks: what's home, and, once it's cooking,
	// a fresh one for what's gone in. Stopping brings back the first.
	const own = tracked && !cooking

	// While it's being shopped for, what's to buy leads, then what's home and what's
	// left out. Otherwise they're as the recipe has them.
	const shopping =
		own && dinner.planned && shopFor.rows.some((row) => row.onList)

	const groupOf = (text: string) => {
		const food = kitchen.find(text)
		const standing = food && kitchen.standing(food)

		if (standing === 'listed' || standing === 'need') return 'buy'

		return standing === 'skipped' ? 'skip' : 'have'
	}

	const group = (key: string, text: string, has: (line: string) => boolean) => {
		const inIt = rows.filter(
			(row) => row.kind === 'ingredient' && has(row.text),
		)

		return inIt.length ? [{ kind: 'heading' as const, key, text }, ...inIt] : []
	}

	const isLeftOut = (text: string) => {
		const food = kitchen.find(text)

		return !!food && kitchen.isSkipped(food)
	}

	// Cooking, they keep the recipe's order, but for what's left out.
	const shown = shopping
		? [
				...group('buy', 'to buy', (text) => groupOf(text) === 'buy'),
				...group('have', 'already have', (text) => groupOf(text) === 'have'),
				...group('skip', 'not using', (text) => groupOf(text) === 'skip'),
			]
		: cooking
			? [
					...rows.filter(
						(row) => row.kind !== 'ingredient' || !isLeftOut(row.text),
					),
					...group('skip', 'not using', isLeftOut),
				]
			: rows

	const ingredients = (
		<table aria-label="ingredients" className="w-full">
			<LazyMotion features={loadSlides} strict>
				<tbody>
					{recipe.ingredients.length ? (
						shown.map((row) => {
							if (row.kind === 'heading')
								return (
									<tr key={row.key} className="border-border border-b">
										<th
											colSpan={1}
											scope="colgroup"
											className="pt-3 pb-2 text-left text-sm font-semibold"
										>
											{row.text}
										</th>
									</tr>
								)

							if (row.kind !== 'ingredient') return null
							const look = ingredientItemLook(row.text)

							const food = tracked ? kitchen.find(row.text) : undefined

							const standing = food && kitchen.standing(food)

							const leftOut =
								cooking || shopping
									? !!food &&
										(cooking ? kitchen.isSkipped(food) : standing === 'skipped')
									: false

							const got = standing === 'have' || standing === 'staple'
							// Water and the like aren't shopped for, so there's nothing to say.
							const plain = own ? shopFor.known && !food : !cooking || leftOut
							const used = !own && cooking && ticks.checked.has(`i${row.index}`)
							const Row = plain ? 'div' : 'label'

							return (
								<m.tr
									key={row.key}
									// Ticked, a food is seen to go where it went.
									layout={(shopping || cooking) && !still ? 'position' : false}
									transition={{ duration: 0.25, ease: 'easeOut' }}
									className="border-border border-b align-top"
								>
									<td>
										<div className="flex items-start">
											{/* All of the row ticks it, for a floury finger. */}
											<Row
												className={cn(
													'flex min-h-11 min-w-0 flex-1 items-start gap-3 py-2.5',
													!plain && 'cursor-pointer',
												)}
											>
												{plain ? (
													own || leftOut ? (
														<span className="size-6 shrink-0" />
													) : null
												) : (
													<TickBox
														className="mt-0.5"
														aria-label={
															own ? `have ${row.text}` : `use ${row.text}`
														}
														checked={own ? got : used}
														disabled={
															finishing || (own && !food && !shopFor.signedOut)
														}
														onChange={() => {
															if (!own) ticks.toggle(`i${row.index}`)
															else if (food) {
																onTouched()
																void kitchen.mark(food, !got)
															} else setSigningIn(true)
														}}
													/>
												)}
												<span
													className="-my-0.5 flex size-9 shrink-0 items-center justify-center"
													aria-hidden
												>
													{look ? (
														<PantrySprite look={look} className="size-9" />
													) : null}
												</span>
												<span
													className={cn(
														'min-w-0 flex-1 transition-opacity',
														(used || leftOut) && 'opacity-45',
													)}
												>
													<IngredientText text={row.text} />
												</span>
											</Row>
											{food && leftOut ? (
												<Button
													variant="ghost"
													size="lg"
													className="-mr-3 shrink-0"
													aria-label={`use ${food.name} after all`}
													disabled={finishing}
													onClick={() =>
														void kitchen.useAfterAll(food, shopping)
													}
												>
													<PlusMark size="inline" />
													use it
												</Button>
											) : food &&
											  (cooking
													? !used
													: shopping && standing === 'listed') ? (
												<Button
													variant="ghost"
													size="icon-lg"
													className="-mr-3 shrink-0"
													title={cooking ? 'not using it' : 'not buying it'}
													aria-label={`not ${cooking ? 'using' : 'buying'} ${food.name}`}
													disabled={finishing}
													onClick={() => {
														if (cooking) void kitchen.leaveOut(food)
														else setLeaving(food)
													}}
												>
													<XIcon weight="bold" aria-hidden />
												</Button>
											) : null}
										</div>
									</td>
								</m.tr>
							)
						})
					) : (
						<tr>
							<td
								colSpan={1}
								className="border-foreground/40 border-dashed p-4 text-sm font-semibold"
							>
								no ingredients yet
							</td>
						</tr>
					)}
				</tbody>
			</LazyMotion>
		</table>
	)

	return (
		<>
			{/* What's home is kept by an account. */}
			<SignInDialog open={signingIn} onOpenChange={setSigningIn} />
			<NotBuying
				food={leaving}
				onClose={() => setLeaving(undefined)}
				onHave={(food) => void kitchen.mark(food, true)}
				onSkip={(food) => void kitchen.leaveOut(food)}
			/>
			<div className="grid gap-10 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @2xl:items-start @2xl:gap-12">
				<section aria-labelledby={ingredientsId}>
					<div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
						<h2
							id={ingredientsId}
							className={cn(sectionLabelClassName, 'scroll-mt-24')}
						>
							ingredients
						</h2>
						{ingredientsAction}
					</div>
					<div className="mt-2">{ingredientsView ?? ingredients}</div>
				</section>
				<section id="steps" className="scroll-mt-6 md:scroll-mt-24">
					<div className="flex min-h-11 items-center justify-between">
						<h2 className={sectionLabelClassName}>steps</h2>
						{cooking ? (
							<button
								type="button"
								onClick={() =>
									document.getElementById(ingredientsId)?.scrollIntoView()
								}
								className="min-h-11 font-semibold underline underline-offset-4 @2xl:hidden"
							>
								ingredients
							</button>
						) : null}
					</div>
					<ol className="mt-2">
						{recipe.steps.length ? (
							stepRows(recipe.steps).map((row) =>
								row.kind === 'group' ? (
									<li
										key={`${row.text}-${row.index}`}
										className="border-border border-b"
									>
										<p className="flex items-start gap-3 pt-3 pb-1">
											{/* Its steps have ticks, not numbers, so it has none either. */}
											{cooking ? null : (
												<span className="text-muted-foreground mt-1 w-5 shrink-0 text-sm font-semibold tabular-nums">
													{row.label}
												</span>
											)}
											<span className="text-base leading-relaxed font-bold">
												<StepText text={row.text} />
											</span>
										</p>
										<ol className="border-border mb-2 ml-8 border-l pl-3">
											{row.children.map((child) => (
												<li key={`${child.text}-${child.index}`}>
													{stepText(child.text, child.label, child.index)}
												</li>
											))}
										</ol>
									</li>
								) : (
									<li
										key={`${row.text}-${row.index}`}
										className="border-border border-b"
									>
										{stepText(row.text, row.label, row.index)}
									</li>
								),
							)
						) : (
							<li className="border-foreground/40 border-dashed p-4 text-sm font-semibold">
								no steps yet
							</li>
						)}
					</ol>
					{cooking ? (
						<div className="mt-6 grid @2xl:justify-start">
							<DoneCooking
								recipeId={recipe.id}
								shop={shopFor}
								left={todo.length}
								finishing={finishing}
								onFinishing={onFinishing}
							/>
						</div>
					) : null}
				</section>
			</div>
		</>
	)
}

// Why a food isn't being bought, since each leaves it somewhere else.
function NotBuying({
	food,
	onClose,
	onHave,
	onSkip,
}: {
	food: Food | undefined
	onClose: () => void
	onHave: (food: Food) => void
	onSkip: (food: Food) => void
}) {
	// Named still as it closes.
	const [last, setLast] = useState(food)

	if (food && food !== last) setLast(food)

	const pick = (then: typeof onHave) => () => {
		onClose()

		if (food) then(food)
	}

	return (
		<Dialog
			open={!!food}
			onOpenChange={(open) => {
				if (!open) onClose()
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>not buying {last?.name}?</DialogTitle>
				</DialogHeader>
				<div className="grid gap-2">
					<Button size="lg" variant="outline" onClick={pick(onHave)}>
						already have it
					</Button>
					<Button size="lg" variant="outline" onClick={pick(onSkip)}>
						not using it in this recipe
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	)
}

// A step as its cook broke it up: each line set a little apart, so a long one
// reads a piece at a time.
const StepText = ({ text }: { text: string }) =>
	text.split('\n').map((line, at) => (
		<span key={at} className="block not-first:mt-2">
			{line}
		</span>
	))

function CookStep({
	recipeId,
	text,
	label,
	index,
	current,
	disabled,
}: {
	recipeId: string
	text: string
	label: string
	index: number
	current: boolean
	disabled: boolean
}) {
	const { checked, toggle } = useTicks(recipeId)
	const done = checked.has(`s${index}`)

	return (
		// The text inside names it, which lint can't see through a component.
		// oxlint-disable-next-line jsx-a11y/label-has-associated-control
		<label className="flex min-h-11 cursor-pointer items-start gap-3 py-3">
			<TickBox
				className="mt-0.5"
				aria-label={`step ${label}: ${text}`}
				checked={done}
				disabled={disabled}
				onChange={() => toggle(`s${index}`)}
			/>
			<span
				className={cn(
					'text-base leading-relaxed transition-opacity',
					done && 'opacity-45',
					current && 'font-semibold',
				)}
			>
				<StepText text={text} />
			</span>
		</label>
	)
}
