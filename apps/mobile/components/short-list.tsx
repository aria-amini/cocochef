import type { Kitchen, PantryItem } from '@cocochef/shared/pantry/use-kitchen'
import { PlusIcon } from 'phosphor-react-native'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Menu } from '~/components/menu'
import { PantryPicture } from '~/components/pantry-item'
import { ListStepper } from '~/components/stepper'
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
// which hold the other answers; on the list a menu holds them.
export function ShortList({
	items,
	kitchen,
	onOpen,
}: {
	items: PantryItem[]
	kitchen: Kitchen
	onOpen?: (item: PantryItem) => void
}) {
	return items.map((item, index) => {
		const out = item.level === 'out'
		const line = kitchen.lineOf(item)

		return (
			<View
				key={item.id}
				className={twMerge(
					'border-border min-h-14 flex-row items-center gap-1 pr-2',
					index > 0 && 'border-t',
				)}
			>
				<Pressable
					accessibilityRole={onOpen ? 'button' : 'text'}
					accessibilityLabel={`${item.name}, ${out ? 'out' : 'running low'}`}
					disabled={!onOpen}
					onPress={() => onOpen?.(item)}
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
							onPress={() => kitchen.list(item)}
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
		)
	})
}
