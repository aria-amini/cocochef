import {
	type Planned,
	useInProgressRow,
} from '@cocochef/shared/cooking/use-in-progress-row'
import type { useNextGrocery } from '@cocochef/shared/groceries/use-next-grocery'
import { TrashIcon, XIcon } from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'

import {
	DishCard,
	dishTitleClassName,
	pageFromHome,
} from '@/components/dish-card'
import { RecipeMenu } from '@/components/recipe-menu'
import { SiteName } from '@/components/site-icon'
import { StageBadge } from '@/components/stage-badge'
import { StartCookingAlone } from '@/components/start-cooking'
import { Button, buttonVariants } from '@/components/ui/button'
import type { homeNow } from '@/lib/home/server'
import { cn } from '@/lib/utils/ui'

type Groceries = ReturnType<typeof useNextGrocery>

// What home leads with once a recipe is started: how far along it is, and the
// way to the shop or to cook it.
export function RecipeUpNext({
	planned,
	groceries,
}: {
	planned: Planned
	groceries: Groceries
}) {
	const { shop, stage, skipping, askedSince, keep, drop } =
		useInProgressRow(planned)

	const shopping = groceries.waiting.some((line) =>
		line.recipes.some((recipe) => recipe.id === planned.recipeId),
	)

	return (
		<section aria-labelledby="up-next">
			<DishCard {...planned}>
				<div className="flex items-start gap-2">
					<div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
						<h3 id="up-next" className={dishTitleClassName}>
							<Link {...pageFromHome(planned.recipeId)}>{planned.title}</Link>
						</h3>
						<SiteName url={planned.sourceUrl} name={planned.siteName} />
						<div aria-live="polite">
							{stage ? <StageBadge stage={stage} /> : null}
						</div>
					</div>
					<RecipeMenu
						label={`${planned.title} options`}
						size="size-10"
						items={[
							{
								key: 'remove',
								label: 'remove',
								icon: TrashIcon,
								onSelect: () => void drop(),
							},
						]}
					/>
				</div>
				{skipping ? (
					<p className="text-muted-foreground text-sm">{skipping}</p>
				) : null}
				{askedSince ? (
					<div className="flex flex-wrap items-center gap-2">
						<p className="flex-1 text-sm font-semibold whitespace-nowrap">
							still making it?{' '}
							<span className="text-muted-foreground">
								started {askedSince}
							</span>
						</p>
						<Button variant="outline" onClick={keep}>
							yes
						</Button>
						<Button variant="outline" onClick={() => void drop()}>
							no, remove it
						</Button>
					</div>
				) : null}
				{/* One button: the shop while there's one to do, then the stove. */}
				<div className="mt-auto grid gap-3">
					{shopping ? (
						<Link to="/groceries" className={buttonVariants({ size: 'lg' })}>
							go shopping
						</Link>
					) : (
						<StartCookingAlone recipeId={planned.recipeId} shop={shop} />
					)}
				</div>
			</DishCard>
		</section>
	)
}

// A recipe on the stove: the step it is on, and the way back.
export function CookingUpNext({
	cooking,
	planned,
}: {
	planned: Planned | undefined
	cooking: NonNullable<Awaited<ReturnType<typeof homeNow>>['cooking']>
}) {
	return (
		<section aria-labelledby="up-next">
			<DishCard {...cooking}>
				<div className="flex items-start gap-2">
					<div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
						<h3 id="up-next" className={dishTitleClassName}>
							<Link {...pageFromHome(cooking.recipeId)}>{cooking.title}</Link>
						</h3>
						<SiteName url={cooking.sourceUrl} name={cooking.siteName} />
						<StageBadge stage={{ at: 'cooking', label: 'cooking' }} />
					</div>
					{planned ? <CookingMenu planned={planned} /> : null}
				</div>
				{cooking.steps ? (
					<div aria-hidden className="flex gap-1">
						{Array.from({ length: cooking.steps }, (_, step) => (
							<span
								key={step}
								className={cn(
									'h-1.5 flex-1 rounded-full',
									step < cooking.on - 1 || cooking.step === null
										? 'bg-frame'
										: 'bg-secondary',
								)}
							/>
						))}
					</div>
				) : null}
				{cooking.step ? (
					<div className="flex flex-col gap-0.5">
						<p className="text-muted-foreground text-sm">
							step {cooking.on} of {cooking.steps}
						</p>
						<p className="line-clamp-3 text-base">{cooking.step}</p>
					</div>
				) : null}
				<div className="mt-auto grid gap-3">
					<Link
						to="/cooking"
						search={{ recipe: cooking.recipeId }}
						className={buttonVariants({ size: 'lg' })}
					>
						keep cooking
					</Link>
				</div>
			</DishCard>
		</section>
	)
}

// Started by mistake, or not happening: off the stove, or off home.
function CookingMenu({ planned }: { planned: Planned }) {
	const router = useRouter()
	const { drop, stop } = useInProgressRow(planned)

	return (
		<RecipeMenu
			label={`${planned.title} options`}
			size="size-10"
			items={[
				{
					key: 'stop',
					label: 'stop cooking',
					icon: XIcon,
					onSelect: () => void stop().then(() => router.invalidate()),
				},
				{
					key: 'remove',
					label: 'remove',
					icon: TrashIcon,
					onSelect: () => void drop().then(() => router.invalidate()),
				},
			]}
		/>
	)
}
