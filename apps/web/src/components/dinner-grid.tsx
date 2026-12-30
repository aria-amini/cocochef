import { type Dinner, dinnerFacts } from '@cocochef/shared/discover/ideas'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { Link } from '@tanstack/react-router'

import { pageFromHome } from '@/components/dish-card'
import { RecipeGlyph } from '@/components/recipe-glyph'
import { SiteName } from '@/components/site-icon'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils/ui'

export type Dish = {
	recipeId: string
	title: string
	imageUrl: string | null
	detail: string
	url: string | null | undefined
	siteName: string | undefined
}

export const asDish = (dinner: Dinner): Dish => ({
	...dinner,
	url: dinner.url,
	detail: dinnerFacts(dinner).join(' · '),
})

const gridClassName = 'grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3'

// Dishes to choose between.
export function DinnerGrid({
	dishes,
	oneRow = false,
}: {
	dishes: readonly Dish[]
	oneRow?: boolean
}) {
	const shown = oneRow ? dishes.slice(0, 3) : dishes

	return (
		<ul className={gridClassName}>
			{shown.map((dish, at) => (
				<li
					key={dish.recipeId}
					// Two to a row on a phone, three wide.
					className={cn('min-w-0', oneRow && at > 1 && 'hidden md:block')}
				>
					<Link
						{...pageFromHome(dish.recipeId)}
						className="flex flex-col gap-1.5 transition motion-safe:active:scale-95"
					>
						{dish.imageUrl ? (
							<img
								src={sizedPhoto(dish.imageUrl, 400)}
								alt=""
								loading="lazy"
								className="bg-muted aspect-4/3 w-full rounded-xl object-cover"
							/>
						) : (
							<span
								className={cn(
									'grid aspect-4/3 w-full place-items-center rounded-xl',
									tileColors[tileColorFor(dish.recipeId)],
								)}
							>
								<RecipeGlyph title={dish.title} size={40} />
							</span>
						)}
						<span className="flex min-w-0 flex-col gap-1">
							<span className="line-clamp-2 text-base leading-tight font-semibold lowercase">
								{dish.title}
							</span>
							<SiteName url={dish.url} name={dish.siteName} />
							<span className="text-muted-foreground text-sm">
								{dish.detail}
							</span>
						</span>
					</Link>
				</li>
			))}
		</ul>
	)
}

// Dinners on their way: the reasons, then the dishes.
export function DinnersPending() {
	return (
		<div aria-hidden className="flex flex-col gap-4">
			<div className="flex gap-2">
				{[0, 1, 2].map((chip) => (
					<Skeleton key={chip} kind="line" className="h-9 w-20" />
				))}
			</div>
			<div className={gridClassName}>
				{[0, 1, 2, 3].map((each) => (
					<div key={each}>
						<Skeleton className="aspect-4/3 w-full" />
						<Skeleton kind="line" className="mt-2 h-4 w-28" />
						<Skeleton kind="line" className="mt-2 h-3.5 w-32" />
						<Skeleton kind="line" className="mt-2 h-3.5 w-16" />
					</div>
				))}
			</div>
		</div>
	)
}
