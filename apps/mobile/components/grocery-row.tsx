import { lineWords } from '@cocochef/shared/groceries/line-words'
import { pantryNameOf } from '@cocochef/shared/groceries/list'
import type { GroceryItem } from '@cocochef/shared/groceries/use-grocery-list'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import * as Haptics from 'expo-haptics'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { FoodPicture } from '~/components/food-picture'
import { EditLine } from '~/components/grocery-edit-line'
import { SwipeRow } from '~/components/swipe-row'
import { Text, Tick } from '~/components/ui'

// A food to buy: its plain name, how much, and under it what tells it from the
// others on the shelf. The box and the picture tick it, and the words open it to
// change in place. Swiped left, it comes off the list; the toast brings it back.
export function GroceryRow({
	item,
	first,
	fresh,
	sayFor,
	onCheck,
	editing,
	onEdit,
	onEdited,
	onChange,
	onUnits,
	onRemove,
}: {
	item: GroceryItem
	first: boolean
	fresh: boolean
	// Whether which dish it's for matters.
	sayFor: boolean
	onCheck: (checked: boolean) => void
	editing: boolean
	onEdit: () => void
	onEdited: () => void
	onChange: (text: string) => void
	onUnits: () => void
	onRemove: () => void
}) {
	const checked = !!item.checkedAt
	const { name, amount, detail } = lineWords(item, sayFor)

	return (
		<SwipeRow says="remove" off={editing} onSwipe={onRemove}>
			<View
				className={twMerge(
					'border-border bg-background min-h-17 flex-row items-stretch',
					!first && 'border-t',
					fresh && 'bg-kitchen-yolk/30',
				)}
			>
				<Pressable
					accessibilityRole="checkbox"
					accessibilityLabel={
						item.brand ? `${item.text}, ${item.brand}` : item.text
					}
					accessibilityState={{ checked }}
					accessibilityActions={[{ name: 'delete', label: 'remove' }]}
					onAccessibilityAction={({ nativeEvent }) => {
						if (nativeEvent.actionName === 'delete') onRemove()
					}}
					onPress={() => {
						void Haptics.selectionAsync()
						onCheck(!checked)
					}}
					className="flex-row items-center gap-4"
				>
					<Tick on={checked} />
					<View className={checked ? 'opacity-45' : ''}>
						<FoodPicture
							food={pantryNameOf(item.text)}
							brand={item.brand}
							look={ingredientItemLook(item.text) ?? { key: 'shaker-jar' }}
							size={48}
						/>
					</View>
				</Pressable>
				{editing ? (
					<EditLine
						item={item}
						onChange={onChange}
						onUnits={onUnits}
						onDone={onEdited}
					/>
				) : (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`edit ${item.text}`}
						onPress={onEdit}
						className={twMerge(
							'flex-1 flex-row items-center gap-4 py-2 pl-4 active:opacity-60',
							checked && 'opacity-45',
						)}
					>
						<View className="flex-1">
							<Text
								className={twMerge(
									'text-xl leading-tight font-semibold',
									checked && 'line-through',
								)}
							>
								{name}
							</Text>
							{detail ? (
								<Text
									numberOfLines={1}
									className="text-muted-foreground text-sm"
								>
									{detail}
								</Text>
							) : null}
						</View>
						{amount ? (
							<Text className="font-semibold tabular-nums">{amount}</Text>
						) : null}
					</Pressable>
				)}
			</View>
		</SwipeRow>
	)
}
