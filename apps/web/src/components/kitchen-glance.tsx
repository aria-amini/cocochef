import type { PantryCategory } from '@cocochef/shared/pantry/model'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import { foodToUseSoon } from '@cocochef/shared/pantry/use-soon'
import { daysWord } from '@cocochef/shared/pantry/words'
import {
	CheckIcon,
	MinusIcon,
	PlusIcon,
	TimerIcon,
} from '@phosphor-icons/react'
import { useState } from 'react'

import { AddFoodField } from '@/components/add-food-field'
import { FoodPicture } from '@/components/food-picture'
import { Badge } from '@/components/ui/badge'
import type { homeNow } from '@/lib/home/server'
import { cn } from '@/lib/utils/ui'

export type KitchenFood = Awaited<ReturnType<typeof homeNow>>['foods'][number]

// What a dinner is built on, and in what order it comes to mind. The rest, such
// as spices and sauces, goes with any of them.
const mains: readonly PantryCategory[] = [
	'meat',
	'vegetables',
	'dairy',
	'grains',
	'cans',
	'frozen',
]

// The kitchen's food to cook around: what won't keep, soonest first, apart from
// the rest.
export function foodsToCook(foods: readonly KitchenFood[]) {
	const soon = foodToUseSoon(foods)

	return {
		all: foods,
		soon,
		rest: mains.flatMap((category) =>
			foods.filter(
				(food) => food.category === category && !soon.includes(food),
			),
		),
	}
}

// A food by its picture and name. `timed` says how long it has left, on its
// picture so every name starts on one line.
function FoodFace({ food, timed }: { food: KitchenFood; timed: boolean }) {
	return (
		<>
			<FoodPicture
				food={food.name}
				brand={food.brand}
				look={resolveSpriteLook(food.name, food.spriteKey)}
				className="size-14"
			/>
			{timed ? (
				<Badge
					tone={food.daysLeft <= 1 ? 'urgent' : 'default'}
					size="small"
					className="relative -mt-3"
				>
					<TimerIcon weight="bold" aria-hidden />
					{daysWord(food.daysLeft)}
				</Badge>
			) : null}
			<span className="line-clamp-2 max-w-full text-sm leading-tight">
				{food.name}
			</span>
		</>
	)
}

const faceClassName =
	'flex w-full flex-col items-center gap-1 text-center transition motion-safe:active:scale-95'

const named = (food: KitchenFood, timed: boolean) =>
	timed ? `${food.name}, ${daysWord(food.daysLeft)}` : food.name

// Food at home, each a tap from its details, as in the pantry.
export function KitchenFoods({
	foods,
	timed = false,
	onOpen,
}: {
	foods: readonly KitchenFood[]
	timed?: boolean
	onOpen: (food: KitchenFood, from: Element) => void
}) {
	return foods.map((food) => (
		<li key={food.id} className="min-w-0">
			<button
				type="button"
				aria-label={named(food, timed)}
				onClick={(event) => onOpen(food, event.currentTarget)}
				className={faceClassName}
			>
				<FoodFace food={food} timed={timed} />
			</button>
		</li>
	))
}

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
	const { soon, rest } = foodsToCook(foods)
	const [open, setOpen] = useState(!foods.length)
	// Folded up, the foods picked lead. They hold still while more are picked.
	const [leading, setLeading] = useState(picked)
	const leads = (food: KitchenFood) => leading.includes(food.name)
	const known = [...soon, ...rest]

	const inOrder = [
		...known,
		// A spice isn't offered, but one put in by name shows.
		...foods.filter(
			(food) => picked.includes(food.name) && !known.includes(food),
		),
	]

	const all = [
		...inOrder.filter(leads),
		...inOrder.filter((food) => !leads(food)),
	]

	return (
		<div className="flex flex-col gap-3">
			<ul
				aria-label="food to use up"
				className="grid grid-cols-4 gap-2 lg:grid-cols-6"
			>
				{(open ? all : all.slice(0, wideFoods)).map((food, at) => {
					const on = picked.includes(food.name)
					const timed = soon.includes(food)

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
								aria-label={named(food, timed)}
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
								<FoodFace food={food} timed={timed} />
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
							onClick={() => {
								setLeading(picked)
								setOpen(!open)
							}}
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
