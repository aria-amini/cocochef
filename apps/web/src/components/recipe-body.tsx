import { useCookDone } from '@cocochef/shared/cooking/use-cook-done'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { foodKey } from '@cocochef/shared/pantry/readiness'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { ingredientViewRows } from '@cocochef/shared/recipes/ingredient-groups'
import type { IngredientCategories } from '@cocochef/shared/recipes/model'
import {
	checkableStepIndexes,
	stepRows,
} from '@cocochef/shared/recipes/step-groups'
import { useFoodTicks } from '@cocochef/shared/recipes/use-readiness'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { useRouter } from '@tanstack/react-router'
import { useId, useState } from 'react'

import { IngredientText } from '@/components/ingredient-text'
import { PantrySprite } from '@/components/pantry-sprite'
import { TickBox } from '@/components/tick-box'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import { useStayAwake } from '@/lib/use-stay-awake'
import { cn } from '@/lib/utils/ui'

const sectionLabelClassName = 'text-xl'

// A recipe to read: its ingredients, each ticked once it's here, and its
// steps, which can be ticked while it's cooked.
export function RecipeBody({
	recipe,
	shop,
	shopFor,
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
	// Another way to show the ingredients, in place of the list as written,
	// and a control beside their heading.
	ingredientsView?: React.ReactNode
	ingredientsAction?: React.ReactNode
}) {
	// What's here is ticked, unless another view of the ingredients takes their
	// place.
	const tracked = shop && !ingredientsView
	const ingredientsId = useId()

	const ticks = useFoodTicks(recipe.id)
	const [finishing, setFinishing] = useState(false)

	// What is known of each line's food. Nothing is, with no account to know it.
	const known = tracked && shopFor.known

	// The ticks' room is kept while that is being read.
	const marked = tracked && shopFor.signedIn

	// Two lines of one food are each their own, but a line the shop left out as a
	// repeat goes by the food's.
	const foods = new Map(
		known
			? [
					...shopFor.rows.map((row) => [foodKey(row.line), row] as const),
					...shopFor.rows.map((row) => [row.line, row] as const),
				]
			: [],
	)

	const rows = ingredientViewRows(
		recipe.ingredients,
		false,
		recipe.ingredientCategories,
	)

	// All of a step is a target for a floury finger: ticked, it steps back, so the
	// eye finds the next one.
	const stepText = (text: string, label: string, index: number) =>
		marked ? (
			<CookStep
				recipeId={recipe.id}
				text={text}
				label={label}
				index={index}
				// A tick now would put it back on the stove.
				disabled={finishing}
			/>
		) : (
			<p className="flex min-h-11 items-start gap-3 py-2.5">
				<span className="text-muted-foreground mt-1 w-5 shrink-0 text-sm font-semibold tabular-nums">
					{label}
				</span>
				<span className="text-base leading-relaxed">{text}</span>
			</p>
		)

	return (
		<div className="flex flex-col gap-8">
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
					{ingredientsView ? (
						<div className="mt-2">{ingredientsView}</div>
					) : (
						<div className="mt-2">
							<table aria-label="ingredients" className="w-full">
								<tbody>
									{recipe.ingredients.length ? (
										rows.map((row) => {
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

											const food =
												foods.get(row.text) ?? foods.get(foodKey(row.text))

											const Row = food ? 'label' : 'div'

											return (
												<tr
													key={row.key}
													className="border-border border-b align-top"
												>
													<td>
														{/* All of the row ticks it, for a thumb on a cart. */}
														<Row
															className={cn(
																'flex min-h-11 items-start gap-3 py-2.5',
																food && 'cursor-pointer',
															)}
														>
															{marked ? (
																<span className="mt-0.5 size-6 shrink-0">
																	{food ? (
																		<TickBox
																			aria-label={`have ${food.name}`}
																			checked={ticks.here(food)}
																			onChange={() => void ticks.toggle(food)}
																		/>
																	) : null}
																</span>
															) : null}
															<span
																className="-my-0.5 flex size-9 shrink-0 items-center justify-center"
																aria-hidden
															>
																{look ? (
																	<PantrySprite
																		look={look}
																		className="size-9"
																	/>
																) : null}
															</span>
															<IngredientText text={row.text} />
														</Row>
													</td>
												</tr>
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
							</table>
						</div>
					)}
				</section>
				<section id="steps" className="scroll-mt-6 md:scroll-mt-24">
					<div className="flex min-h-11 items-center justify-between">
						<h2 className={sectionLabelClassName}>steps</h2>
						{marked ? (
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
											{marked ? null : (
												<span className="text-muted-foreground mt-1 w-5 shrink-0 text-sm font-semibold tabular-nums">
													{row.label}
												</span>
											)}
											<span className="text-base leading-relaxed font-bold">
												{row.text}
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
					{marked ? (
						<Cooked
							recipeId={recipe.id}
							shop={shopFor}
							steps={recipe.steps}
							finishing={finishing}
							onFinishing={setFinishing}
						/>
					) : null}
				</section>
			</div>
		</div>
	)
}

function CookStep({
	recipeId,
	text,
	label,
	index,
	disabled,
}: {
	recipeId: string
	text: string
	label: string
	index: number
	disabled: boolean
}) {
	const { checked, toggle } = useTicks(recipeId)
	const done = checked.has(`s${index}`)

	return (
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
				)}
			>
				{text}
			</span>
		</label>
	)
}

// The screen stays lit once a step is ticked, since hands are full.
function StayAwake() {
	useStayAwake()

	return null
}

// The end of a cook, after its last step. Grey until every step is ticked, and
// asked about before then. A recipe with none is still cooked, from its
// ingredients.
function Cooked({
	recipeId,
	shop,
	steps,
	finishing,
	onFinishing,
}: {
	recipeId: string
	shop: RecipeShop
	steps: string[]
	finishing: boolean
	onFinishing: (finishing: boolean) => void
}) {
	const router = useRouter()
	const { checked, settled } = useTicks(recipeId)
	const cook = useCookDone(recipeId, shop)
	const [asking, setAsking] = useState(false)

	const left = checkableStepIndexes(steps).filter(
		(index) => !checked.has(`s${index}`),
	).length

	async function finish() {
		// Tapped twice as the question closes, it's cooked once.
		if (finishing) return

		const entry = () => router.state.location.state.__TSR_key
		const here = entry()

		setAsking(false)
		onFinishing(true)
		await settled()

		// Left meanwhile, the cook stays where they went.
		if ((await cook.cooked()) && entry() === here)
			await router.navigate({ to: '/' })
		onFinishing(false)
	}

	return (
		<div className="mt-6 grid @2xl:justify-start">
			{checked.size ? <StayAwake /> : null}
			<Button
				size="lg"
				variant={left ? 'early' : 'default'}
				// What's home says which food it used up.
				disabled={finishing || shop.reading}
				onClick={() => {
					if (left) setAsking(true)
					else void finish()
				}}
			>
				done cooking
			</Button>
			<Dialog open={asking} onOpenChange={setAsking}>
				<DialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>done already?</DialogTitle>
						<DialogDescription>
							{left} {left === 1 ? "step isn't" : "steps aren't"} ticked off
							yet.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button variant="outline" onClick={() => setAsking(false)}>
							not yet
						</Button>
						<Button onClick={() => void finish()}>done cooking</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}
