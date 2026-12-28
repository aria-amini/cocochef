import type { GroceryItem } from '@cocochef/shared/groceries/use-grocery-list'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import * as Haptics from 'expo-haptics'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { FoodPicture } from '~/components/food-picture'
import { SwipeRow } from '~/components/swipe-row'
import { Text, Tick } from '~/components/ui'

// A row on the list: all of it ticks, so a thumb finds it without looking.
// Swiped left, it comes off the list; the toast brings it back.
export function GroceryRow({
	item,
	first,
	fresh,
	also,
	onCheck,
	onRemove,
}: {
	item: GroceryItem
	first: boolean
	fresh: boolean
	// The other recipes that want it, when sorted by recipe.
	also: string | undefined
	onCheck: (checked: boolean) => void
	onRemove: () => void
}) {
	const checked = !!item.checkedAt

	return (
		<SwipeRow says="remove" onSwipe={onRemove}>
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
				className={twMerge(
					'border-border bg-card min-h-15 flex-row items-center gap-3.5 px-4 py-2',
					!first && 'border-t',
					fresh && 'bg-secondary',
				)}
			>
				<Tick on={checked} />
				<View className={checked ? 'opacity-50' : ''}>
					<FoodPicture
						food={item.text}
						brand={item.brand}
						look={ingredientItemLook(item.text)}
					/>
				</View>
				<View className="flex-1">
					<Text
						className={twMerge(
							'text-lg',
							checked && 'text-muted-foreground line-through',
						)}
					>
						{item.text}
						{item.brand ? (
							<Text className="text-muted-foreground text-lg">
								{' '}
								· {item.brand}
							</Text>
						) : null}
					</Text>
					{also && !checked ? (
						<Text
							numberOfLines={1}
							className="text-muted-foreground text-xs font-semibold"
						>
							also for {also}
						</Text>
					) : null}
				</View>
			</Pressable>
		</SwipeRow>
	)
}
