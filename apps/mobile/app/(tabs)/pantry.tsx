import { categorySprites } from '@cocochef/shared/pantry/catalog'
import { keepsAWhile } from '@cocochef/shared/pantry/kinds'
import type { PantryCategory } from '@cocochef/shared/pantry/model'
import { staplesByShelf } from '@cocochef/shared/pantry/shelves'
import { standardLook } from '@cocochef/shared/pantry/tinted-sprites'
import {
	useKitchen,
	type Kitchen,
	type PantryItem,
} from '@cocochef/shared/pantry/use-kitchen'
import {
	boughtAgo,
	byShortness,
	tileNote,
	timelineOf,
} from '@cocochef/shared/pantry/words'
import { Link, Tabs } from 'expo-router'
import { PlusIcon, ShoppingCartIcon } from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { PantryDetails, PantryPicture } from '~/components/pantry-item'
import { Sprite } from '~/components/sprite'
import { Broken, Button, Loading, Text } from '~/components/ui'
import { usePantryList, usePull, useRefresh, useWaiting } from '~/lib/kitchen'
import { color } from '~/lib/theme'

export default function PantryTab() {
	const pantry = usePantryList()

	if (pantry.isPending) return <Loading />

	if (!pantry.data)
		return <Broken error={pantry.error} retry={() => void pantry.refetch()} />

	return <Pantry saved={pantry.data} />
}

// What the kitchen holds, all of it as pictures, as on the website: what to use
// first, what to get more of, what it isn't sure is still there, and what keeps,
// shelf by shelf. Each opens its details.
function Pantry({ saved }: { saved: PantryItem[] }) {
	const refresh = useRefresh('pantry', 'groceries')
	const kitchen = useKitchen({ saved, waiting: useWaiting(), refresh })
	const [openId, setOpenId] = useState<string>()

	const { kept, toCheck, items } = kitchen
	const open = items.find((item) => item.id === openId)
	// Soonest first.
	const toUse = timelineOf(kept).flatMap((stretch) => stretch.items)
	// Staples say so on their own shelf.
	const freshShort = byShortness(kept).filter((item) => !keepsAWhile(item))

	const shelf = (label: string, foods: PantryItem[]) =>
		foods.length ? (
			<View key={label} className="gap-3">
				<ShelfName>{label}</ShelfName>
				<View className="flex-row flex-wrap gap-y-4">
					{foods.map((item) => (
						<FoodTile
							key={item.id}
							item={item}
							listed={!!kitchen.lineOf(item)}
							onOpen={() => setOpenId(item.id)}
							onRemove={() => kitchen.remove(item)}
						/>
					))}
				</View>
			</View>
		) : null

	return (
		<>
			<Tabs.Screen
				options={{
					headerRight: () => (
						<Link href="/food" asChild>
							<Pressable
								accessibilityRole="link"
								accessibilityLabel="add food"
								className="mr-2 min-h-11 flex-row items-center gap-1.5 px-2 active:opacity-60"
							>
								<PlusIcon size={16} weight="bold" color={color.frameInk} />
								<Text className="text-frame-foreground text-sm font-semibold">
									add
								</Text>
							</Pressable>
						</Link>
					),
				}}
			/>
			<ScrollView
				contentContainerClassName="gap-7 p-4 pb-24"
				refreshControl={usePull(refresh)}
			>
				{items.length ? (
					<>
						{shelf('use up first', toUse)}
						{shelf('get more', freshShort)}
						{toCheck.length ? (
							<NotSure items={toCheck} kitchen={kitchen} />
						) : null}
						{staplesByShelf(kept).map(({ label, items: foods }) =>
							shelf(label, foods),
						)}
					</>
				) : (
					<Empty />
				)}
			</ScrollView>
			{open ? (
				<PantryDetails
					key={open.id}
					item={open}
					kitchen={kitchen}
					onClose={() => setOpenId(undefined)}
				/>
			) : null}
		</>
	)
}

const ShelfName = ({ children }: { children: string }) => (
	<Text
		accessibilityRole="header"
		className="text-muted-foreground text-sm font-semibold"
	>
		{children}
	</Text>
)

// One food: its picture over its name, faded once it's out, and on the picture's
// corner what's worth saying: low, out, or how long it has when that isn't long.
function FoodTile({
	item,
	listed,
	onOpen,
	onRemove,
}: {
	item: PantryItem
	listed: boolean
	onOpen: () => void
	onRemove: () => void
}) {
	const { out, note, short, tone } = tileNote(item)

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={[
				item.name,
				item.brand,
				note,
				listed && 'on your list',
			]
				.filter(Boolean)
				.join(', ')}
			accessibilityActions={[{ name: 'delete', label: 'remove' }]}
			onAccessibilityAction={({ nativeEvent }) => {
				if (nativeEvent.actionName === 'delete') onRemove()
			}}
			onPress={onOpen}
			className="w-1/4 items-center gap-1 px-1 active:opacity-60"
		>
			<View>
				<View className={out ? 'opacity-40' : ''}>
					<PantryPicture item={item} size={60} />
				</View>
				{short ? (
					// Paper under its tint, so the picture doesn't show through.
					<View className="bg-background absolute -top-1 -left-3 overflow-hidden rounded-full">
						<View
							className={twMerge(
								'min-w-6 items-center px-1.5 py-0.5',
								tones[tone],
							)}
						>
							<Text className="text-xs font-bold">{short}</Text>
						</View>
					</View>
				) : null}
			</View>
			<Text numberOfLines={2} className="text-center text-sm leading-tight">
				{item.name}
			</Text>
			{listed ? (
				<ShoppingCartIcon size={13} weight="bold" color={color.muted} />
			) : null}
		</Pressable>
	)
}

const tones = {
	now: 'bg-kitchen-tomato/25',
	soon: 'bg-kitchen-yolk/45',
	later: 'bg-muted',
}

const emptyPreview: PantryCategory[] = [
	'spices',
	'meat',
	'dairy',
	'vegetables',
	'fruit',
	'grains',
]

function Empty() {
	return (
		<View className="border-foreground/30 items-center gap-4 rounded-xl border border-dashed p-10">
			<View className="flex-row gap-3">
				{emptyPreview.map((category) => (
					<Sprite
						key={category}
						look={standardLook({ key: categorySprites[category] })}
						size={32}
					/>
				))}
			</View>
			<View className="gap-1">
				<Text className="text-center text-lg font-bold">nothing here yet</Text>
				<Text className="text-muted-foreground text-center text-sm font-semibold">
					recipes and groceries check here for what you already have
				</Text>
			</View>
			<Link href="/food" asChild>
				<Pressable
					accessibilityRole="link"
					className="bg-primary min-h-12 flex-row items-center gap-2 rounded-md px-4 active:opacity-60"
				>
					<PlusIcon size={14} weight="bold" color={color.background} />
					<Text className="text-primary-foreground text-sm font-semibold">
						stock up
					</Text>
				</Pressable>
			</Link>
		</View>
	)
}

// Some of the kitchen's food, by name: rows in one box.
const Stretch = ({
	label,
	children,
}: {
	label: string
	children: ReactNode
}) => (
	<View className="gap-2">
		<ShelfName>{label}</ShelfName>
		<View className="bg-card border-border overflow-hidden rounded-xl border">
			{children}
		</View>
	</View>
)

// Food whose days are up: probably eaten, maybe not. It isn't counted on
// anywhere until the cook says it's still there.
function NotSure({
	items,
	kitchen,
}: {
	items: PantryItem[]
	kitchen: Kitchen
}) {
	return (
		<Stretch label="still have these?">
			{items.map((item, index) => (
				<View
					key={item.id}
					className={twMerge(
						'border-border min-h-15 flex-row items-center gap-3 px-4 py-2',
						index > 0 && 'border-t',
					)}
				>
					<View className="opacity-60">
						<PantryPicture item={item} />
					</View>
					<View className="flex-1">
						<Text numberOfLines={1}>{item.name}</Text>
						<Text className="text-muted-foreground text-xs font-semibold">
							{boughtAgo(item.boughtDaysAgo)}
						</Text>
					</View>
					<Button
						quiet
						small
						disabled={kitchen.changing}
						onPress={() => kitchen.stillThere(item)}
					>
						still have it
					</Button>
					<Button
						quiet
						small
						className="border-transparent px-2"
						onPress={() => kitchen.remove(item)}
					>
						gone
					</Button>
				</View>
			))}
		</Stretch>
	)
}
