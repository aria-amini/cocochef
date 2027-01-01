import type { Stage } from '@cocochef/shared/cooking/stage'
import {
	type Planned,
	useInProgressRow,
} from '@cocochef/shared/cooking/use-in-progress-row'
import { usePlanWrites } from '@cocochef/shared/cooking/use-plans'
import { findInPantry } from '@cocochef/shared/pantry/foods'
import { foodToUseSoon } from '@cocochef/shared/pantry/use-soon'
import { TimerIcon, TrashIcon } from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'

import {
	DishCard,
	dishTitleClassName,
	pageFromHome,
	stepsFromHome,
} from '@/components/dish-card'
import { CountBubble } from '@/components/grocery-badge'
import type { KitchenFood } from '@/components/kitchen-glance'
import { RecipeMenu } from '@/components/recipe-menu'
import { SiteName } from '@/components/site-icon'
import { StageBadge } from '@/components/stage-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import type { homeNow } from '@/lib/home/server'
import { cn } from '@/lib/utils/ui'

// What home leads with once a recipe is started and shopped for: how far along
// it is, and the way to cook it.
export function RecipeUpNext({
	planned,
	foods,
}: {
	planned: Planned
	foods: readonly KitchenFood[]
}) {
	const { stage, listed, skipping, askedSince, keep, drop } =
		useInProgressRow(planned)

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
							{/* What's on the list is on its button. */}
							{stage && !(stage.at === 'buy' && listed) ? (
								<StageBadge stage={stage} />
							) : null}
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
				{stage?.at === 'ready' ? (
					<CookBy ingredients={planned.ingredients} foods={foods} />
				) : null}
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
				{stage ? (
					<NextStep
						recipeId={planned.recipeId}
						stage={stage}
						listed={listed}
						size="lg"
					/>
				) : null}
			</DishCard>
		</section>
	)
}

// Where a dinner's buttons go: its recipe, and the grocery list while it has
// food for it, which is next, so it's the solid one. With none listed yet, the
// recipe's page is where it's added. Neither starts anything: cooking
// starts on the recipe's own page.
export function NextStep({
	recipeId,
	stage,
	listed,
	size = 'default',
}: {
	recipeId: string
	stage: Stage
	// How much of its food is waiting on the list.
	listed: number
	size?: 'default' | 'lg'
}) {
	if (stage.at === 'cooking')
		return (
			<div className="mt-auto grid">
				<Link {...stepsFromHome(recipeId)} className={buttonVariants({ size })}>
					keep cooking
				</Link>
			</div>
		)

	const buying = stage.at === 'buy' && listed > 0

	return (
		<div className="mt-auto flex flex-wrap gap-2">
			<Link
				{...pageFromHome(recipeId)}
				className={buttonVariants({
					size,
					variant: buying ? 'outline' : 'default',
					className: 'flex-1',
				})}
			>
				go to recipe
			</Link>
			{buying ? (
				<Link
					to="/groceries"
					className={buttonVariants({ size, className: 'flex-1' })}
				>
					go to groceries
					<CountBubble count={listed} />
				</Link>
			) : null}
		</div>
	)
}

// How long there is to cook it: until the first of its food goes off.
export function CookBy({
	ingredients,
	foods,
}: {
	ingredients: readonly string[]
	foods: readonly KitchenFood[]
}) {
	const used = ingredients.flatMap((line) => findInPantry(line, foods) ?? [])
	const [first] = foodToUseSoon(used, 1)

	if (!first) return null

	return (
		<p className="flex items-start gap-2 text-base">
			<TimerIcon
				size={18}
				weight="bold"
				aria-hidden
				className="mt-0.5 shrink-0"
			/>
			<span>
				<span className="font-semibold">
					{first.daysLeft <= 0
						? 'cook it today'
						: first.daysLeft === 1
							? 'cook it by tomorrow'
							: `cook it within ${first.daysLeft} days`}
				</span>
				<span className="text-muted-foreground">
					, use the {first.name} first
				</span>
			</span>
		</p>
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
					{planned ? (
						<PlannedMenu planned={planned} />
					) : (
						<UnplannedMenu cooking={cooking} />
					)}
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
						{...stepsFromHome(cooking.recipeId)}
						className={buttonVariants({ size: 'lg' })}
					>
						keep cooking
					</Link>
				</div>
			</DishCard>
		</section>
	)
}

function PlannedMenu({ planned }: { planned: Planned }) {
	const { drop } = useInProgressRow(planned)

	return <CookingMenu title={planned.title} drop={drop} />
}

// On the stove from a step ticked, never planned: only its ticks go.
function UnplannedMenu({
	cooking: { recipeId, title },
}: {
	cooking: { recipeId: string; title: string }
}) {
	const plans = usePlanWrites()

	return (
		<CookingMenu
			title={title}
			drop={() =>
				plans.drop(recipeId).catch(() => {
					toast.error("couldn't save that — try again")
				})
			}
		/>
	)
}

// Not happening: off home.
function CookingMenu({
	title,
	drop,
}: {
	title: string
	drop: () => Promise<void>
}) {
	const router = useRouter()

	return (
		<RecipeMenu
			label={`${title} options`}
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
	)
}
