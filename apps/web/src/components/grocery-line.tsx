import { pantryNameOf } from '@cocochef/shared/groceries/list'
import type { GroceryItem as Item } from '@cocochef/shared/groceries/use-grocery-list'
import { foodOf } from '@cocochef/shared/pantry/foods'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import {
	ingredientSubject,
	splitIngredientAmount,
} from '@cocochef/shared/recipes/ingredient-line'

import { FoodPicture } from '@/components/food-picture'
import { TickBox } from '@/components/tick-box'
import { cn } from '@/lib/utils/ui'

// Which dish a food is for matters only with more than one.
export const forSeveral = (items: readonly Item[]) =>
	new Set(items.flatMap((item) => item.recipes.map((recipe) => recipe.id)))
		.size > 1

// A food to buy, the same on the list and in the shop: its plain name, how
// much, and under it what tells it from the others on the shelf. All of it
// ticks, so in the shop a thumb finds it without looking.
export function GroceryLine({
	id,
	item,
	checked,
	sayFor,
	small = false,
	onCheck,
}: {
	id: string
	item: Pick<Item, 'text' | 'brand' | 'recipes'>
	checked: boolean
	sayFor: boolean
	// Beside something else on home, not on a page of its own.
	small?: boolean
	onCheck: (checked: boolean) => void
}) {
	const { amount, name: whole } = splitIngredientAmount(item.text)
	const name = foodOf(item.text)?.name ?? ingredientSubject(item.text)

	const details = [
		item.brand,
		whole.toLowerCase() === name.toLowerCase() ? null : whole,
		sayFor && item.recipes.length
			? item.recipes.length > 1
				? `for ${item.recipes.length} dishes`
				: `for ${item.recipes[0]?.title.toLowerCase()}`
			: null,
	].filter(Boolean)

	return (
		<label
			htmlFor={id}
			className={cn(
				'flex cursor-pointer items-center',
				small ? 'min-h-13 gap-3 py-1.5' : 'min-h-17 gap-4 py-2',
			)}
		>
			<TickBox
				id={id}
				aria-label={item.text}
				checked={checked}
				onChange={(event) => onCheck(event.target.checked)}
			/>
			<span
				className={cn(
					'flex min-w-0 flex-1 items-center transition-opacity',
					small ? 'gap-3' : 'gap-4',
					checked && 'opacity-45',
				)}
			>
				<FoodPicture
					food={pantryNameOf(item.text)}
					brand={item.brand}
					look={ingredientItemLook(item.text) ?? { key: 'shaker-jar' }}
					className={small ? 'size-9' : 'size-12'}
				/>
				<span className="flex min-w-0 flex-1 flex-col">
					<span
						className={cn(
							'leading-tight font-semibold',
							small ? 'text-base' : 'text-xl',
							checked && 'line-through',
						)}
					>
						{name}
					</span>
					{details.length ? (
						<span className="text-muted-foreground truncate text-sm">
							{details.join(' · ')}
						</span>
					) : null}
				</span>
				{amount ? (
					<span
						className={cn(
							'shrink-0 tabular-nums',
							small
								? 'text-muted-foreground text-sm'
								: 'text-base font-semibold',
						)}
					>
						{amount}
					</span>
				) : null}
			</span>
		</label>
	)
}
