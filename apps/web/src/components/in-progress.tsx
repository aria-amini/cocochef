import {
	useInProgressRow,
	type Planned,
} from '@cocochef/shared/cooking/use-in-progress-row'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { TrashIcon } from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'

import { stepsFromHome } from '@/components/dish-card'
import type { KitchenFood } from '@/components/kitchen-glance'
import { RecipeGlyph } from '@/components/recipe-glyph'
import { RecipeMenu } from '@/components/recipe-menu'
import { SiteName } from '@/components/site-icon'
import { StageBadge } from '@/components/stage-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { CookBy } from '@/components/up-next'
import { cn } from '@/lib/utils/ui'

// The dinners picked, all alike and side by side where there's room, each saying
// how far along it is and ready to cook once its food is here.
export function InProgress({
	recipes,
	foods,
}: {
	recipes: readonly Planned[]
	foods: readonly KitchenFood[]
}) {
	if (!recipes.length) return null

	return (
		<ul className="grid grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] gap-3">
			{recipes.map((planned) => (
				<InProgressRow key={planned.recipeId} planned={planned} foods={foods} />
			))}
		</ul>
	)
}

function InProgressRow({
	planned,
	foods,
}: {
	planned: Planned
	foods: readonly KitchenFood[]
}) {
	const { stage, skipping, askedSince, keep, drop } = useInProgressRow(planned)

	const router = useRouter()

	return (
		<li className="bg-card border-border flex min-w-0 flex-col gap-3 rounded-xl border p-3">
			<div className="flex items-start gap-2">
				<Link
					to="/recipes/$recipeId"
					params={{ recipeId: planned.recipeId }}
					className="flex min-w-0 flex-1 items-start gap-3"
				>
					{planned.imageUrl ? (
						<img
							src={sizedPhoto(planned.imageUrl, 400)}
							alt=""
							className="border-border size-20 shrink-0 rounded-xl border object-cover"
						/>
					) : (
						<span
							aria-hidden
							className={cn(
								'border-border grid size-20 shrink-0 place-items-center rounded-xl border',
								tileColors[tileColorFor(planned.recipeId)],
							)}
						>
							<RecipeGlyph title={planned.title} size={26} />
						</span>
					)}
					<span className="flex min-w-0 flex-col gap-1">
						<span className="line-clamp-2 leading-tight font-bold lowercase">
							{planned.title}
						</span>
						<SiteName url={planned.sourceUrl} name={planned.siteName} />
						{stage ? <StageBadge stage={stage} /> : null}
						{skipping ? (
							<span className="text-muted-foreground text-xs font-semibold">
								{skipping}
							</span>
						) : null}
					</span>
				</Link>
				<RecipeMenu
					label={`${planned.title} options`}
					size="size-10"
					items={[
						{
							key: 'remove',
							label: 'remove',
							icon: TrashIcon,
							onSelect: () => void drop().then(() => router.invalidate()),
						},
					]}
				/>
			</div>
			{askedSince ? (
				<div className="flex flex-wrap items-center gap-2">
					<span className="flex-1 text-sm font-semibold whitespace-nowrap">
						still making it?{' '}
						<span className="text-muted-foreground">started {askedSince}</span>
					</span>
					<span className="flex gap-2">
						<Button variant="outline" onClick={keep}>
							yes
						</Button>
						<Button variant="outline" onClick={() => void drop()}>
							no, remove it
						</Button>
					</span>
				</div>
			) : null}
			{stage?.at === 'ready' ? (
				<CookBy ingredients={planned.ingredients} foods={foods} />
			) : null}
			{stage && stage.at !== 'buy' ? (
				<div className="mt-auto grid">
					<Link
						{...stepsFromHome(planned.recipeId)}
						className={buttonVariants()}
					>
						{stage.at === 'cooking' ? 'keep cooking' : 'cook'}
					</Link>
				</div>
			) : null}
		</li>
	)
}
