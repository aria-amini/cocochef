import {
	useInProgressRow,
	type Planned,
} from '@cocochef/shared/cooking/use-in-progress-row'
import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { CheckIcon, TrashIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useId, useRef } from 'react'

import { AnyLeft } from '@/components/recipe-cook'
import { RecipeGlyph } from '@/components/recipe-glyph'
import { RecipeMenu } from '@/components/recipe-menu'
import { ReadinessMark } from '@/components/recipe-ready'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

// The recipes being shopped for and still to cook: on from the first food
// sent to the list, off once cooked. Each says how far along its shop is.
export function InProgress() {
	const recipes = useInProgress(true)
	const headingId = useId()

	if (!recipes.data?.length) return null

	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-3">
			<h2
				id={headingId}
				className="flex items-baseline justify-between text-lg font-semibold"
			>
				in progress
				<span className="text-muted-foreground text-sm font-bold tabular-nums">
					{recipes.data.length}
				</span>
			</h2>
			<ul className="bg-card border-border flex flex-col rounded-xl border px-4">
				{recipes.data.map((planned) => (
					<InProgressRow key={planned.recipeId} planned={planned} />
				))}
			</ul>
		</section>
	)
}

function InProgressRow({ planned }: { planned: Planned }) {
	const row = useRef<HTMLLIElement>(null)

	const { readiness, skipping, askedSince, keep, drop, done } =
		useInProgressRow(planned)

	return (
		<li
			ref={row}
			className="border-border flex flex-col gap-3 border-b py-3 last:border-0"
		>
			<div className="flex items-center gap-2">
				<Link
					to="/recipes/$recipeId"
					params={{ recipeId: planned.recipeId }}
					className="flex min-w-0 flex-1 items-center gap-3"
				>
					{planned.imageUrl ? (
						<img
							src={sizedPhoto(planned.imageUrl, 400)}
							alt=""
							className="border-border size-14 shrink-0 rounded-xl border object-cover"
						/>
					) : (
						<span
							aria-hidden
							className={cn(
								'border-border grid size-14 shrink-0 place-items-center rounded-xl border',
								tileColors[tileColorFor(planned.recipeId)],
							)}
						>
							<RecipeGlyph title={planned.title} size={26} />
						</span>
					)}
					<span className="flex min-w-0 flex-col gap-1">
						<span className="truncate font-bold">{planned.title}</span>
						{readiness ? (
							<ReadinessMark state={readiness.state} label={readiness.label} />
						) : null}
						{skipping ? (
							<span className="text-muted-foreground text-xs font-semibold">
								{skipping}
							</span>
						) : null}
					</span>
				</Link>
				{/* Cooked, or not happening: either, without opening it. */}
				<RecipeMenu
					label={`${planned.title} options`}
					size="size-10"
					items={[
						{
							key: 'done',
							label: 'done cooking',
							icon: CheckIcon,
							onSelect: done.start,
						},
						{
							key: 'remove',
							label: 'remove',
							icon: TrashIcon,
							onSelect: drop,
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
						<Button variant="outline" onClick={drop}>
							no, remove it
						</Button>
					</span>
				</div>
			) : null}
			{done.asking ? (
				<AnyLeft
					anchor={() => row.current}
					fresh={done.fresh}
					onClose={done.stopAsking}
					onDone={(usedUp) => void done.finish(usedUp)}
				/>
			) : null}
		</li>
	)
}
