import type { Stage } from '@cocochef/shared/cooking/stage'
import {
	type Planned,
	useInProgressRow,
} from '@cocochef/shared/cooking/use-in-progress-row'
import { usePlanWrites } from '@cocochef/shared/cooking/use-plans'
import { findInPantry } from '@cocochef/shared/pantry/foods'
import { foodToUseSoon } from '@cocochef/shared/pantry/use-soon'
import { ShoppingCartIcon, TimerIcon, TrashIcon } from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'

import {
	DishCard,
	dishTitleClassName,
	pageFromHome,
	stepsFromHome,
} from '@/components/dish-card'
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
	const { stage, skipping, askedSince, keep, drop } = useInProgressRow(planned)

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
							{/* What's to buy is on the button. */}
							{stage && stage.at !== 'buy' ? (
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
				<div className="mt-auto grid gap-3">
					{stage ? (
						<NextStep recipeId={planned.recipeId} stage={stage} size="lg" />
					) : null}
				</div>
			</DishCard>
		</section>
	)
}

// What a dinner's button does: to the grocery list while there's food to buy, with
// cooking it anyway beside that, and then to its steps.
export function NextStep({
	recipeId,
	stage,
	size = 'default',
}: {
	recipeId: string
	stage: Stage
	size?: 'default' | 'lg'
}) {
	const plans = usePlanWrites()

	if (stage.at === 'cooking')
		return (
			<Link {...stepsFromHome(recipeId)} className={buttonVariants({ size })}>
				keep cooking
			</Link>
		)

	// Started as it opens, from the top, where its food is got ready.
	const start = () =>
		void plans.start(recipeId).catch(() => {
			toast.error("couldn't save that — try again")
		})

	if (stage.at === 'ready')
		return (
			<Link
				{...pageFromHome(recipeId)}
				onClick={start}
				className={buttonVariants({ size })}
			>
				cook
			</Link>
		)

	return (
		<div className="flex gap-2">
			<Link
				to="/groceries"
				className={buttonVariants({ size, className: 'min-w-0 flex-1' })}
			>
				<ShoppingCartIcon weight="bold" aria-hidden />
				shop
				<span className="font-normal">· {stage.label}</span>
			</Link>
			<Link
				{...pageFromHome(recipeId)}
				onClick={start}
				className={buttonVariants({ variant: 'outline', size })}
			>
				cook
			</Link>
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
