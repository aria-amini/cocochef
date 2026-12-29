import { Dialog } from '@base-ui/react/dialog'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { recipeEffort } from '@cocochef/shared/recipes/effort'
import { ingredientViewRows } from '@cocochef/shared/recipes/ingredient-groups'
import { ingredientHeading } from '@cocochef/shared/recipes/ingredient-line'
import type { IngredientCategories } from '@cocochef/shared/recipes/model'
import { hostOf, isYouTube } from '@cocochef/shared/recipes/source'
import {
	checkableStepIndexes,
	stepRows,
} from '@cocochef/shared/recipes/step-groups'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { useRecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	ArrowsOutSimpleIcon,
	BookmarkSimpleIcon,
	GlobeHemisphereWestIcon,
	LinkSimpleIcon,
	LockSimpleIcon,
	XIcon,
	YoutubeLogoIcon,
} from '@phosphor-icons/react'
import { useId, useState } from 'react'

import { RecipeFacts } from '@/components/effort-card'
import { IngredientText } from '@/components/ingredient-text'
import { PageTitle } from '@/components/page'
import { PantrySprite } from '@/components/pantry-sprite'
import { DoneCooking } from '@/components/recipe-cook'
import { RecipeGlyph } from '@/components/recipe-glyph'
import { RecipeRating } from '@/components/recipe-rating'
import { ReadinessPill } from '@/components/recipe-ready'
import { importSiteForUrl, importSiteLogo } from '@/lib/import/sites'
import { cn } from '@/lib/utils/ui'

// What a recipe needs to be read: every page that shows one, in the shelf, in
// the finder's preview and on a shared link, draws it with this.
export type ReadableRecipe = {
	id: string
	title: string
	imageUrl: string | null
	sourceUrl: string | null
	links?: string[] | undefined
	sourceNotes?: string | null | undefined
	notes?: string | null | undefined
	servings: number | null
	totalMinutes: number | null
	prepMinutes?: number | null | undefined
	// What the page it came from says its readers thought of it.
	ratingValue?: number | null | undefined
	ratingCount?: number | null | undefined
	commentCount?: number | null | undefined
	ingredients: string[]
	ingredientCategories?: IngredientCategories | undefined
	steps: string[]
}

const sectionLabelClassName = 'text-xl'

export function RecipeReader({
	recipe,
	actions,
	authorship,
	status,
	heading = 'h1',
	corner,
	shop = false,
	cover = false,
	ingredientsView,
	ingredientsAction,
}: {
	recipe: ReadableRecipe
	// What the reader can do with it, under the title: save, edit, share.
	actions?: React.ReactNode
	authorship?: string | undefined
	status?:
		| { saved: boolean; visibility?: 'public' | 'private' | undefined }
		| undefined
	heading?: 'h1' | 'h2'
	// An action that floats on the photo's corner, as saving it does.
	corner?: React.ReactNode
	// Whether the ingredients can be shopped for, as well as cooked.
	shop?: boolean
	// Whether, on a phone, its photo opens the page, from edge to edge.
	cover?: boolean
	// Another way to show the ingredients, in place of the list as written,
	// and a control beside their heading.
	ingredientsView?: React.ReactNode
	ingredientsAction?: React.ReactNode
}) {
	const [checked, setChecked] = useState<Set<string>>(() => new Set())
	const shopFor = useRecipeShop(recipe.id, recipe.ingredients, shop)
	// What's home and on the list speaks up, unless another view of the
	// ingredients takes their place.
	const tracked = shop && !ingredientsView
	const ingredientsId = useId()
	const covered = cover && !!recipe.imageUrl

	const toggle = (item: string) =>
		setChecked((current) => {
			const next = new Set(current)

			if (next.has(item)) next.delete(item)
			else next.add(item)

			return next
		})

	const rows = ingredientViewRows(
		recipe.ingredients,
		false,
		recipe.ingredientCategories,
	)

	const RowBody = 'label'

	// Every step ticked off: the cook is most likely done.
	const stepIndexes = checkableStepIndexes(recipe.steps)

	const stepsDone =
		stepIndexes.length > 0 &&
		stepIndexes.every((index) => checked.has(`s${index}`))

	// The foods it takes, without its section names.
	const foods = recipe.ingredients.filter(
		(line) => line.trim() && ingredientHeading(line) === undefined,
	)

	// What the page it came from says its readers thought of it.
	const rating =
		recipe.ratingValue !== null &&
		recipe.ratingValue !== undefined &&
		recipe.ratingCount
			? { value: recipe.ratingValue, count: recipe.ratingCount }
			: undefined

	// What it asks of the cook: its time, the meals it makes, how they keep.
	const effort = recipeEffort({ ...recipe, foods })

	const stepBox = (
		text: string,
		index: number,
		label: string,
		nested = false,
	) => {
		const item = `s${index}`
		const done = checked.has(item)

		return (
			<RowBody
				className={cn(
					'flex min-h-11 cursor-pointer items-start gap-3',
					nested ? 'py-2' : 'py-2.5',
				)}
			>
				<input
					type="checkbox"
					aria-label={`step ${label}: ${text}`}
					checked={done}
					onChange={() => toggle(item)}
					className="accent-kitchen-basil mt-0.5 size-6 shrink-0"
				/>
				<span className="text-muted-foreground mt-1 w-5 shrink-0 text-sm font-semibold tabular-nums">
					{label}
				</span>
				<span
					className={cn(
						'text-base leading-relaxed',
						done && 'text-muted-foreground line-through',
					)}
				>
					{text}
				</span>
			</RowBody>
		)
	}

	return (
		<div className="@container">
			<div
				className={cn(
					'flex gap-4',
					recipe.imageUrl
						? 'flex-col @xl:flex-row @xl:items-start @xl:gap-6'
						: 'items-start',
				)}
			>
				<div
					className={cn(
						'relative shrink-0',
						recipe.imageUrl && '@xl:w-72',
						covered && 'max-md:-mt-photo max-md:-mx-6',
					)}
				>
					{recipe.imageUrl ? (
						<PhotoFullScreen
							src={recipe.imageUrl}
							title={recipe.title}
							covered={covered}
						/>
					) : (
						<span
							aria-hidden
							className={cn(
								'border-border grid size-16 shrink-0 place-items-center rounded-xl border md:size-24',
								tileColors[tileColorFor(recipe.id)],
							)}
						>
							<RecipeGlyph title={recipe.title} className="size-9 md:size-14" />
						</span>
					)}
					{corner}
					{/* With a bookmark to press, the saved mark would say it twice. */}
					{corner ? null : status?.saved || status?.visibility ? (
						<span className="absolute -top-1 -right-1 flex gap-1">
							{status.saved && !status.visibility ? (
								<span
									className="bg-card border-border grid size-6 place-items-center rounded-md border"
									title="saved recipe"
								>
									<span className="sr-only">saved recipe</span>
									<BookmarkSimpleIcon
										size={14}
										weight="fill"
										aria-hidden
										className="text-kitchen-eggplant"
									/>
								</span>
							) : null}
							{status.visibility ? (
								<span
									className="bg-card border-border grid size-6 place-items-center rounded-md border"
									title={
										status.visibility === 'public'
											? 'public recipe'
											: 'private recipe'
									}
								>
									<span className="sr-only">
										{status.visibility === 'public'
											? 'public recipe'
											: 'private recipe'}
									</span>
									{status.visibility === 'public' ? (
										<GlobeHemisphereWestIcon size={14} aria-hidden />
									) : (
										<LockSimpleIcon size={14} aria-hidden />
									)}
								</span>
							) : null}
						</span>
					) : null}
				</div>
				<div className="min-w-0">
					<PageTitle as={heading} className="text-3xl lowercase md:text-4xl">
						{recipe.title}
					</PageTitle>
					{authorship ? (
						<p className="text-muted-foreground mt-2 text-sm">{authorship}</p>
					) : null}
					<RecipeFacts
						effort={effort}
						rating={rating ? <RecipeRating rating={rating} /> : undefined}
						// Under the rating, a line each, so the three fit across a
						// phone.
						from={
							recipe.sourceUrl || recipe.links?.length ? (
								<RecipeFrom recipe={recipe} stacked={!!rating} />
							) : undefined
						}
					/>
				</div>
			</div>
			{actions}
			<div className="mt-8 grid gap-10 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @2xl:items-start @2xl:gap-12">
				<section aria-labelledby={ingredientsId}>
					<div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
						<h2 id={ingredientsId} className={sectionLabelClassName}>
							ingredients
						</h2>
						{ingredientsAction}
						{/* What the kitchen says of the food, by its heading: what's
						    missing, or with an empty pantry, an offer to shop for it. */}
						{tracked ? (
							<ReadinessPill recipeId={recipe.id} shop={shopFor} />
						) : null}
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
											const item = `i${row.index}`
											const id = `ingredient-${row.index}`
											const done = checked.has(item)
											const look = ingredientItemLook(row.text)

											return (
												<tr
													key={row.key}
													className="border-border border-b align-top"
												>
													<td>
														<label className="flex min-h-11 cursor-pointer items-start gap-3 py-2.5">
															<input
																type="checkbox"
																id={id}
																aria-label={row.text}
																checked={done}
																onChange={() => toggle(item)}
																className="accent-kitchen-basil mt-1 size-6 shrink-0"
															/>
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
															<IngredientText text={row.text} done={done} />
														</label>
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
											<span className="text-muted-foreground mt-1 ml-9 w-5 shrink-0 text-sm font-semibold tabular-nums">
												{row.label}
											</span>
											<span className="text-base leading-relaxed font-bold">
												{row.text}
											</span>
										</p>
										<ol className="border-border mb-2 ml-3 border-l pl-3">
											{row.children.map((child) => (
												<li key={`${child.text}-${child.index}`}>
													{stepBox(child.text, child.index, child.label, true)}
												</li>
											))}
										</ol>
									</li>
								) : (
									<li
										key={`${row.text}-${row.index}`}
										className="border-border border-b"
									>
										{stepBox(row.text, row.index, row.label)}
									</li>
								),
							)
						) : (
							<li className="border-foreground/40 border-dashed p-4 text-sm font-semibold">
								no steps yet
							</li>
						)}
					</ol>
					{tracked ? (
						<DoneCooking
							recipeId={recipe.id}
							shop={shopFor}
							stepsDone={stepsDone}
						/>
					) : null}
				</section>
			</div>
			{recipe.sourceNotes ? (
				<section className="mt-10">
					<h2 className={sectionLabelClassName}>recipe notes</h2>
					<p className="mt-3 text-base leading-relaxed whitespace-pre-line">
						{recipe.sourceNotes}
					</p>
				</section>
			) : null}
			{recipe.notes ? (
				<section className="mt-10">
					<h2 className={sectionLabelClassName}>notes</h2>
					<p className="mt-2 p-4 text-sm font-semibold whitespace-pre-line">
						{recipe.notes}
					</p>
				</section>
			) : null}
		</div>
	)
}

// Where the recipe came from, quietly: its page or video, and any other
// links, run together with dots.
function RecipeFrom({
	recipe,
	stacked = false,
}: {
	recipe: ReadableRecipe
	// One under another, without dots.
	stacked?: boolean
}) {
	const source = recipe.sourceUrl
		? importSiteForUrl(recipe.sourceUrl)
		: undefined

	const video = recipe.sourceUrl ? isYouTube(recipe.sourceUrl) : false

	const link =
		'hover:text-foreground inline-flex items-center gap-1.5 underline'

	const items = [
		recipe.sourceUrl ? (
			<a
				key="source"
				href={recipe.sourceUrl}
				target="_blank"
				rel="noreferrer"
				className={link}
			>
				{video ? (
					<YoutubeLogoIcon size={16} weight="fill" aria-hidden />
				) : source ? (
					<img
						src={importSiteLogo(source.id)}
						alt=""
						className="size-4 shrink-0 no-underline"
					/>
				) : null}
				{video ? 'watch on youtube' : hostOf(recipe.sourceUrl)}
			</a>
		) : null,
		...(recipe.links ?? []).map((extra, index) => (
			<a
				// The same page can be linked twice; its place tells them apart.
				// oxlint-disable-next-line react/no-array-index-key
				key={`link-${index}`}
				href={extra}
				target="_blank"
				rel="noreferrer"
				className={link}
			>
				{isYouTube(extra) ? (
					<YoutubeLogoIcon size={16} weight="fill" aria-hidden />
				) : (
					<LinkSimpleIcon size={16} aria-hidden />
				)}
				{isYouTube(extra) ? 'youtube video' : hostOf(extra)}
			</a>
		)),
	].filter((item) => item !== null)

	if (!items.length) return null

	if (stacked)
		return items.map((item) => (
			<span key={item.key} className="truncate">
				{item}
			</span>
		))

	return (
		// Every item leads with a dot; the one that starts a line hangs past the
		// left edge and is cut off, so no line starts or ends on a dot.
		<span className="block overflow-hidden">
			<span className="-ml-4 flex flex-wrap items-center gap-y-1">
				{items.map((item) => (
					<span
						key={item.key}
						className="inline-flex items-center pl-1.5 before:mr-1.5 before:w-1 before:text-center before:content-['·']"
					>
						{item}
					</span>
				))}
			</span>
		</span>
	)
}

// The recipe's photo, which opens to the whole screen on a tap, uncropped,
// and closes on a tap, the cross, or escape.
function PhotoFullScreen({
	src,
	title,
	covered,
}: {
	src: string
	title: string
	covered: boolean
}) {
	return (
		<Dialog.Root>
			<Dialog.Trigger
				aria-label={`see the photo of ${title} full screen`}
				className="group relative block w-full cursor-zoom-in"
			>
				<img
					src={sizedPhoto(src, 800)}
					alt={title}
					className={cn(
						'aspect-[4/3] w-full rounded-xl object-cover',
						covered && 'max-md:aspect-square max-md:rounded-none',
					)}
				/>
				<span
					aria-hidden
					className={cn(
						'bg-card/90 border-border absolute right-2 bottom-2 grid size-8 place-items-center rounded-full border shadow-md transition-transform group-hover:scale-110',
						covered && 'max-md:right-4 max-md:bottom-4',
					)}
				>
					<ArrowsOutSimpleIcon size={16} weight="bold" />
				</span>
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Backdrop className="bg-foreground fixed inset-0 z-50" />
				<Dialog.Popup className="fixed inset-0 z-50 grid place-items-center p-4 outline-none md:p-10">
					<Dialog.Title className="sr-only">{title}</Dialog.Title>
					<Dialog.Close
						aria-label="close the photo"
						className="grid size-full cursor-zoom-out place-items-center"
					>
						<img
							src={src}
							alt={title}
							className="max-h-full max-w-full rounded-xl object-contain"
						/>
					</Dialog.Close>
					<Dialog.Close
						aria-label="close"
						className="bg-card text-foreground absolute top-4 right-4 grid size-11 place-items-center rounded-full shadow-md"
					>
						<XIcon size={20} weight="bold" aria-hidden />
					</Dialog.Close>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	)
}
