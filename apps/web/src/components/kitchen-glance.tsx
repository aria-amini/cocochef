import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import {
	type KitchenFood,
	useFoodPicks,
} from '@cocochef/shared/pantry/use-food-picks'
import {
	CheckIcon,
	MinusIcon,
	PlusIcon,
	TimerIcon,
} from '@phosphor-icons/react'

import { AddFoodField } from '@/components/add-food-field'
import { FoodPicture } from '@/components/food-picture'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils/ui'

// A food by its picture and name. `days` says how long it has left, on its
// picture so every name starts on one line.
function FoodFace({
	food,
	days,
}: {
	food: KitchenFood
	days: string | undefined
}) {
	return (
		<>
			<FoodPicture
				food={food.name}
				brand={food.brand}
				look={resolveSpriteLook(food.name, food.spriteKey)}
				className="size-14"
			/>
			{days ? (
				<Badge
					tone={food.daysLeft <= 1 ? 'urgent' : 'default'}
					size="small"
					className="relative -mt-3"
				>
					<TimerIcon weight="bold" aria-hidden />
					{days}
				</Badge>
			) : null}
			<span className="line-clamp-2 max-w-full text-sm leading-tight">
				{food.name}
			</span>
		</>
	)
}

const faceClassName =
	'flex w-full flex-col items-center gap-1 text-center transition motion-safe:press-95'

// How many show before the rest are asked for, on a phone and wide.
const phoneFoods = 3

const wideFoods = 5

// The food at home to cook with, as many as the cook wants at once: what won't
// keep first, and the rest a tap away.
export function FoodPicks({
	foods,
	picked,
	most,
	onPick,
	onAdd,
}: {
	foods: readonly KitchenFood[]
	picked: readonly string[]
	most: number
	onPick: (food: string) => void
	// Food at home that the kitchen doesn't know of yet.
	onAdd: (text: string) => void
}) {
	const { all, daysOf, open, toggle } = useFoodPicks(foods, picked)

	return (
		<div className="flex flex-col gap-3">
			<ul
				aria-label="food to use up"
				className="grid grid-cols-4 gap-2 lg:grid-cols-6"
			>
				{(open ? all : all.slice(0, wideFoods)).map((food, at) => {
					const on = picked.includes(food.name)
					const days = daysOf(food)

					return (
						<li
							key={food.id}
							className={cn(
								'min-w-0',
								!open && at >= phoneFoods && 'hidden lg:block',
							)}
						>
							<button
								type="button"
								aria-label={days ? `${food.name}, ${days}` : food.name}
								aria-pressed={on}
								disabled={!on && picked.length >= most}
								onClick={() => onPick(food.name)}
								className={cn(
									faceClassName,
									'relative h-full rounded-xl border-2 px-0.5 py-2 disabled:opacity-45',
									on
										? 'border-kitchen-basil bg-kitchen-basil/20'
										: 'border-transparent',
								)}
							>
								<FoodFace food={food} days={days} />
								{on ? (
									<span
										aria-hidden
										className="bg-kitchen-basil text-background absolute -top-2 -right-1 grid size-5 place-items-center rounded-full"
									>
										<CheckIcon size={12} weight="bold" />
									</span>
								) : null}
							</button>
						</li>
					)
				})}
				{foods.length ? (
					<li className="min-w-0">
						<button
							type="button"
							onClick={toggle}
							className={cn(faceClassName, 'px-0.5 py-2')}
						>
							<span className="border-foreground/40 grid size-14 place-items-center rounded-xl border border-dashed">
								{open ? (
									<MinusIcon size={18} weight="bold" aria-hidden />
								) : (
									<PlusIcon size={18} weight="bold" aria-hidden />
								)}
							</span>
							<span className="text-sm leading-tight">
								{open
									? 'show less'
									: all.length > phoneFoods
										? 'more food'
										: 'add food'}
							</span>
						</button>
					</li>
				) : null}
			</ul>
			{open ? (
				<div className="sm:max-w-xs">
					<AddFoodField
						label="add food to use up"
						placeholder="something else…"
						onAdd={onAdd}
					/>
				</div>
			) : null}
		</div>
	)
}
