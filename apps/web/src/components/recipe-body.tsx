import { useStage } from '@cocochef/shared/cooking/use-stage'
import { foodKey } from '@cocochef/shared/pantry/readiness'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { ingredientViewRows } from '@cocochef/shared/recipes/ingredient-groups'
import type { IngredientCategories } from '@cocochef/shared/recipes/model'
import { stepRows } from '@cocochef/shared/recipes/step-groups'
import { useFoodSays } from '@cocochef/shared/recipes/use-readiness'
import { useRecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { useId } from 'react'

import { FoodMark } from '@/components/food-mark'
import { IngredientText } from '@/components/ingredient-text'
import { PantrySprite } from '@/components/pantry-sprite'
import { StageBadge } from '@/components/stage-badge'
import { StartCooking } from '@/components/start-cooking'

const sectionLabelClassName = 'text-xl'

// A recipe to read: its ingredients, each with whether it is home, and its
// steps. Buying is the groceries tab's, and cooking has its own screen.
export function RecipeBody({
	recipe,
	shop,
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
	// Another way to show the ingredients, in place of the list as written,
	// and a control beside their heading.
	ingredientsView?: React.ReactNode
	ingredientsAction?: React.ReactNode
}) {
	const shopFor = useRecipeShop(recipe.id, recipe.ingredients, shop)
	// What's home and on the list speaks up, unless another view of the
	// ingredients takes their place.
	const tracked = shop && !ingredientsView
	const ingredientsId = useId()

	const at = useStage(recipe.id, shopFor)
	const says = useFoodSays(recipe.id, shopFor)

	// What is known of each line's food. Nothing is, with no account to know it.
	const known = tracked && shopFor.known

	// With an empty pantry nothing is said to be missing. The marks' room is kept
	// while that is being read.
	const marked = tracked && shopFor.signedIn && (!known || shopFor.stocked)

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

	const stepText = (text: string, label: string) => (
		<p className="flex min-h-11 items-start gap-3 py-2.5">
			<span className="text-muted-foreground mt-1 w-5 shrink-0 text-sm font-semibold tabular-nums">
				{label}
			</span>
			<span className="text-base leading-relaxed">{text}</span>
		</p>
	)

	return (
		<div className="flex flex-col gap-8">
			{tracked ? (
				<div className="grid empty:hidden @2xl:justify-start">
					<StartCooking recipeId={recipe.id} shop={shopFor} at={at} />
				</div>
			) : null}
			<div className="grid gap-10 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @2xl:items-start @2xl:gap-12">
				<section aria-labelledby={ingredientsId}>
					<div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
						<h2 id={ingredientsId} className={sectionLabelClassName}>
							ingredients
						</h2>
						{ingredientsAction}
						{at.stage && tracked ? <StageBadge stage={at.stage} /> : null}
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

											return (
												<tr
													key={row.key}
													className="border-border border-b align-top"
												>
													<td>
														<div className="flex min-h-11 items-start gap-3 py-2.5">
															{marked ? (
																// As wide as the mark, which reaches further for a finger.
																<span className="-my-1.5 -ml-3 grid size-11 shrink-0 place-items-center">
																	{food ? (
																		<FoodMark row={food} says={says} />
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
														</div>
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
				<section>
					<div className="flex min-h-11 items-center">
						<h2 className={sectionLabelClassName}>steps</h2>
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
											<span className="text-muted-foreground mt-1 w-5 shrink-0 text-sm font-semibold tabular-nums">
												{row.label}
											</span>
											<span className="text-base leading-relaxed font-bold">
												{row.text}
											</span>
										</p>
										<ol className="border-border mb-2 ml-8 border-l pl-3">
											{row.children.map((child) => (
												<li key={`${child.text}-${child.index}`}>
													{stepText(child.text, child.label)}
												</li>
											))}
										</ol>
									</li>
								) : (
									<li
										key={`${row.text}-${row.index}`}
										className="border-border border-b"
									>
										{stepText(row.text, row.label)}
									</li>
								),
							)
						) : (
							<li className="border-foreground/40 border-dashed p-4 text-sm font-semibold">
								no steps yet
							</li>
						)}
					</ol>
				</section>
			</div>
		</div>
	)
}
