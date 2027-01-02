import { Dialog } from '@base-ui/react/dialog'
import { importSiteForUrl, importSiteLogo } from '@cocochef/shared/import/sites'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { recipeEffort } from '@cocochef/shared/recipes/effort'
import { ingredientHeading } from '@cocochef/shared/recipes/ingredient-line'
import type { IngredientCategories } from '@cocochef/shared/recipes/model'
import { hostOf, isYouTube } from '@cocochef/shared/recipes/source'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { useRecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	GlobeHemisphereWestIcon,
	LinkSimpleIcon,
	XIcon,
	YoutubeLogoIcon,
} from '@phosphor-icons/react'
import { useState } from 'react'

import { RecipeFacts } from '@/components/effort-card'
import { NextForRecipe } from '@/components/next-for-recipe'
import { PageTitle } from '@/components/page'
import { RecipeBody } from '@/components/recipe-body'
import { RecipeGlyph } from '@/components/recipe-glyph'
import { RecipeRating } from '@/components/recipe-rating'
import { useScrolledPast } from '@/lib/use-scrolled-past'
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
	status?: { visibility?: 'public' | 'private' | undefined } | undefined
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
	const covered = cover && !!recipe.imageUrl
	const shopFor = useRecipeShop(recipe.id, recipe.ingredients, shop)
	// Said after the last step, while the top of the page can still stop it.
	const [finishing, setFinishing] = useState(false)
	// Once the cook has ticked a food, they're likely making it.
	const [touched, setTouched] = useState(false)
	// What's next for it, and where that goes once it's scrolled away.
	const [next, setNext] = useState<HTMLElement | null>(null)
	const [bar, setBar] = useState<HTMLElement | null>(null)
	const scrolledPast = useScrolledPast(next)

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

	return (
		<div className="@container">
			<div
				className={cn(
					'flex gap-4',
					recipe.imageUrl
						? 'flex-col @xl:flex-row @xl:items-center @xl:gap-6'
						: 'items-start',
				)}
			>
				<div
					className={cn(
						'relative shrink-0',
						recipe.imageUrl && '@xl:w-52 @4xl:w-80',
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
					{!corner && status?.visibility === 'public' ? (
						<span className="absolute -top-1 -right-1 flex gap-1">
							{/* Most are private, so only a public one is marked. */}
							<span
								className="bg-card border-border grid size-6 place-items-center rounded-md border"
								title="public recipe"
							>
								<span className="sr-only">public recipe</span>
								<GlobeHemisphereWestIcon size={14} aria-hidden />
							</span>
						</span>
					) : null}
				</div>
				<div className="min-w-0 flex-1">
					<PageTitle
						as={heading}
						className="min-w-0 text-3xl lowercase md:text-4xl"
					>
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
					{/* What's next for it comes before what's in it, so ingredients
					    and steps start level. Its room is kept while the kitchen is
					    read and from step to step. */}
					{shop && !ingredientsView ? (
						<div
							ref={setNext}
							className="mt-5 flex min-h-27 flex-wrap content-start gap-2"
						>
							<NextForRecipe
								recipeId={recipe.id}
								shop={shopFor}
								steps={recipe.steps}
								finishing={finishing}
								touched={touched}
								bar={scrolledPast ? bar : null}
							/>
						</div>
					) : null}
				</div>
			</div>
			{actions}
			<div className="mt-5 @xl:mt-7">
				<RecipeBody
					recipe={recipe}
					shop={shop}
					shopFor={shopFor}
					finishing={finishing}
					onFinishing={setFinishing}
					onTouched={() => setTouched(true)}
					ingredientsView={ingredientsView}
					ingredientsAction={ingredientsAction}
				/>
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
			{/* Over the page as it scrolls, and under it at the end. */}
			{shop && cover && !ingredientsView ? (
				<div
					ref={setBar}
					className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-10 -mx-3 md:bottom-6 md:mx-auto md:max-w-md"
				/>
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
				className="block w-full cursor-zoom-in"
			>
				<img
					src={sizedPhoto(src, 800)}
					alt={title}
					className={cn(
						'aspect-[4/3] w-full rounded-xl object-cover',
						covered && 'max-md:aspect-square max-md:rounded-none',
					)}
				/>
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
