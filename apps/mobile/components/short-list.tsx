import type { Kitchen, PantryItem } from '@cocochef/shared/pantry/use-kitchen'
import { PlusIcon } from 'phosphor-react-native'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Menu } from '~/components/menu'
import { PantryPicture } from '~/components/pantry-item'
import { ListStepper } from '~/components/stepper'
import { SwipeRow } from '~/components/swipe-row'
import { IconButton, Text } from '~/components/ui'

export const Pill = ({
	children,
	bad = false,
}: {
	children: string
	bad?: boolean
}) => (
	<View
		className={twMerge(
			'rounded-md px-1.5 py-0.5',
			bad ? 'bg-kitchen-tomato/15' : 'bg-kitchen-yolk/25',
		)}
	>
		<Text className="text-xs font-bold">{children}</Text>
	</View>
)

// Food that's low or out, then one control: a plus to put it on the list, or
// how much once it's there. In the pantry the row opens the food's details,
// which hold the other answers; on the list a tap adds it, and a menu holds
// them. Swiped left, the food is gone.
export function ShortList({
	items,
	kitchen,
	onOpen,
	onAdd = kitchen.list,
}: {
	items: PantryItem[]
	kitchen: Kitchen
	onOpen?: (item: PantryItem) => void
	onAdd?: (item: PantryItem) => void
}) {
	return items.map((item, index) => {
		const out = item.level === 'out'
		const line = kitchen.lineOf(item)

		return (
			<SwipeRow key={item.id} says="gone" onSwipe={() => kitchen.remove(item)}>
				<View
					className={twMerge(
						'border-border bg-card min-h-14 flex-row items-center gap-1 pr-2',
						index > 0 && 'border-t',
					)}
				>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`${onOpen ? '' : 'add '}${item.name}, ${out ? 'out' : 'running low'}`}
						onPress={() => (onOpen ?? onAdd)(item)}
						className="min-h-14 flex-1 flex-row items-center gap-3 pl-4 active:opacity-60"
					>
						<PantryPicture item={item} />
						<Text numberOfLines={1} className="shrink">
							{item.name}
						</Text>
						<Pill bad={out}>{out ? 'out' : 'low'}</Pill>
					</Pressable>
					{line ? (
						<ListStepper
							name={item.name}
							text={line.text}
							disabled={kitchen.changing}
							onStep={(by) => kitchen.step(line, by)}
							onTakeOff={() => kitchen.unlist(line)}
						/>
					) : (
						<View className="border-input rounded-md border">
							<IconButton
								icon={PlusIcon}
								size={16}
								label={`add ${item.name} to your list`}
								disabled={kitchen.isListing(item)}
								onPress={() => onAdd(item)}
							/>
						</View>
					)}
					{onOpen ? null : (
						<Menu
							label={`more for ${item.name}`}
							items={[
								{
									label: 'i have enough',
									onPress: () => kitchen.setLevel(item, 'plenty'),
								},
								{
									label: 'don’t keep this',
									onPress: () => kitchen.remove(item),
								},
							]}
						/>
					)}
				</View>
			</SwipeRow>
		)
	})
}
