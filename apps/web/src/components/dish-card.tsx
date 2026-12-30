import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { Link } from '@tanstack/react-router'

import { RecipeGlyph } from '@/components/recipe-glyph'
import { cn } from '@/lib/utils/ui'

// A recipe's page, opened from home.
export const pageFromHome = (recipeId: string) =>
	({
		to: '/recipes/$recipeId',
		params: { recipeId },
		state: { foundBy: '' },
	}) as const

// The same, open at its steps.
export const stepsFromHome = (recipeId: string) =>
	({ ...pageFromHome(recipeId), hash: 'steps' }) as const

export const dishTitleClassName =
	'line-clamp-2 min-w-0 font-heading text-xl leading-tight font-bold lowercase'

// The one dish home leads with: a big photo, over its words on a phone and
// beside them on a wide screen.
export function DishCard({
	recipeId,
	title,
	imageUrl,
	children,
}: {
	recipeId: string
	title: string
	imageUrl: string | null
	children: React.ReactNode
}) {
	return (
		<div className="bg-card border-border grid overflow-hidden rounded-xl border lg:min-h-80 lg:grid-cols-5">
			<Link
				{...pageFromHome(recipeId)}
				tabIndex={-1}
				aria-hidden
				className="bg-muted relative block aspect-2/1 min-h-0 overflow-hidden lg:col-span-3 lg:aspect-auto"
			>
				{imageUrl ? (
					<img
						// A new photo, not the last one held until this one lands.
						key={recipeId}
						src={sizedPhoto(imageUrl, 800)}
						alt=""
						className="absolute inset-0 size-full object-cover"
					/>
				) : (
					<span
						className={cn(
							'grid size-full place-items-center',
							tileColors[tileColorFor(recipeId)],
						)}
					>
						<RecipeGlyph title={title} size={72} />
					</span>
				)}
			</Link>
			<div className="flex min-w-0 flex-col gap-4 p-4 lg:col-span-2 lg:p-6">
				{children}
			</div>
		</div>
	)
}
