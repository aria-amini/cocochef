import { lineWords } from '@cocochef/shared/groceries/line-words'
import { pantryNameOf } from '@cocochef/shared/groceries/list'
import type { GroceryItem as Item } from '@cocochef/shared/groceries/use-grocery-list'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'

import { FoodPicture } from '@/components/food-picture'
import { TickBox } from '@/components/tick-box'
import { cn } from '@/lib/utils/ui'

// A food to buy, the same on the list and in the shop: its plain name, how
// much, and under it what tells it from the others on the shelf. All of it
// ticks, or, where it can be changed, the box and the picture tick and the
// words open it to edit.
export function GroceryLine({
	id,
	item,
	checked,
	sayFor,
	onCheck,
	onEdit,
}: {
	id: string
	item: Pick<Item, 'text' | 'brand' | 'recipes'>
	checked: boolean
	sayFor: boolean
	onCheck: (checked: boolean) => void
	onEdit?: () => void
}) {
	const { amount, name, detail } = lineWords(item, sayFor)

	const tick = (
		<GroceryTick id={id} item={item} checked={checked} onCheck={onCheck} />
	)

	const words = (
		<>
			<span className="flex min-w-0 flex-1 flex-col">
				<span
					className={cn(
						'leading-tight font-semibold',
						'text-xl',
						checked && 'line-through',
					)}
				>
					{name}
				</span>
				{detail ? (
					<span className="text-muted-foreground truncate text-sm">
						{detail}
					</span>
				) : null}
			</span>
			{amount ? (
				<span
					className={cn('shrink-0 tabular-nums', 'text-base font-semibold')}
				>
					{amount}
				</span>
			) : null}
		</>
	)

	const wordsClassName = cn(
		'flex min-w-0 flex-1 items-center transition-opacity',
		'gap-4 py-2 pl-4',
		checked && 'opacity-45',
	)

	if (!onEdit)
		return (
			<label
				htmlFor={id}
				className={cn('flex cursor-pointer items-center', 'min-h-17')}
			>
				{tick}
				<span className={wordsClassName}>{words}</span>
			</label>
		)

	return (
		<div className={cn('flex items-stretch', 'min-h-17')}>
			<label htmlFor={id} className="flex shrink-0 cursor-pointer items-center">
				{tick}
			</label>
			<button
				type="button"
				aria-label={`edit ${item.text}`}
				onClick={onEdit}
				className={cn(wordsClassName, 'text-left')}
			>
				{words}
			</button>
		</div>
	)
}

// The box, and the food's picture, which is as good a place to tap.
export function GroceryTick({
	id,
	item,
	checked,
	onCheck,
}: {
	id: string
	item: Pick<Item, 'text' | 'brand'>
	checked: boolean
	onCheck: (checked: boolean) => void
}) {
	return (
		<span className={cn('flex items-center', 'gap-4')}>
			<TickBox
				id={id}
				aria-label={item.text}
				checked={checked}
				onChange={(event) => onCheck(event.target.checked)}
			/>
			<span className={cn('transition-opacity', checked && 'opacity-45')}>
				<FoodPicture
					food={pantryNameOf(item.text)}
					brand={item.brand}
					look={ingredientItemLook(item.text) ?? { key: 'shaker-jar' }}
					className={'size-12'}
				/>
			</span>
		</span>
	)
}
