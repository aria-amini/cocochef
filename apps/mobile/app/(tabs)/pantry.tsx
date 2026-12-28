import { categorySprites } from '@cocochef/shared/pantry/catalog'
import type { PantryCategory } from '@cocochef/shared/pantry/model'
import { standardLook } from '@cocochef/shared/pantry/tinted-sprites'
import {
	useKitchen,
	type Kitchen,
	type PantryItem,
} from '@cocochef/shared/pantry/use-kitchen'
import {
	boughtAgo,
	byShortness,
	daysWord,
	getsMore,
	leftOf,
	timelineOf,
} from '@cocochef/shared/pantry/words'
import { Link } from 'expo-router'
import {
	CaretDownIcon,
	CaretRightIcon,
	CaretUpIcon,
	PlusIcon,
	SnowflakeIcon,
} from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { PantryDetails, PantryPicture } from '~/components/pantry-item'
import { Pill, ShortList } from '~/components/short-list'
import { Sprite } from '~/components/sprite'
import { SwipeRow } from '~/components/swipe-row'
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

// What the kitchen holds, as a timeline of how long it has: what's low or
// out, what to use now, this week and next, and what it isn't sure is still
// there. What keeps a while sits on the shelves, one tap away.
function Pantry({ saved }: { saved: PantryItem[] }) {
	const refresh = useRefresh('pantry', 'groceries')
	const kitchen = useKitchen({ saved, waiting: useWaiting(), refresh })
	const [openId, setOpenId] = useState<string>()

	const { kept, toCheck, items } = kitchen
	const short = byShortness(kept)
	const stretches = timelineOf(kept)
	const open = items.find((item) => item.id === openId)

	return (
		<>
			<ScrollView
				contentContainerClassName="gap-4 p-4 pb-24"
				refreshControl={usePull(refresh)}
			>
				{items.length ? (
					<>
						{short.length ? (
							<RunningLow
								items={short}
								kitchen={kitchen}
								onOpen={(item) => setOpenId(item.id)}
							/>
						) : null}
						{stretches.map((stretch) => (
							<Stretch key={stretch.label} label={stretch.label}>
								{stretch.items.map((item, index) => (
									<FoodRow
										key={item.id}
										item={item}
										first={index === 0}
										onOpen={() => setOpenId(item.id)}
										onRemove={() => kitchen.remove(item)}
									/>
								))}
							</Stretch>
						))}
						{toCheck.length ? (
							<NotSure items={toCheck} kitchen={kitchen} />
						) : null}
						{!stretches.length && !toCheck.length ? <NothingFresh /> : null}
						<Link href="/food" asChild>
							<Pressable
								accessibilityRole="link"
								className="min-h-11 flex-row items-center gap-1.5 active:opacity-60"
							>
								<Text className="text-muted-foreground text-sm font-semibold">
									see all your food
								</Text>
								<CaretRightIcon size={12} weight="bold" color={color.muted} />
							</Pressable>
						</Link>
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

// No fresh food yet: where it comes from, in its place.
const NothingFresh = () => (
	<View className="border-foreground/30 flex-row items-center gap-3 rounded-xl border border-dashed p-4">
		<View className="opacity-40">
			<Sprite
				look={standardLook({ key: categorySprites.vegetables })}
				size={40}
			/>
		</View>
		<View className="flex-1 gap-0.5">
			<Text className="font-semibold">no fresh food expiring soon</Text>
			<Text className="text-muted-foreground text-sm">
				produce and perishables show up here when they’re within two weeks of
				expiring
			</Text>
		</View>
	</View>
)

// Food that's low or out, folded to one line: a few pictures, how many, and
// how many are on the list.
function RunningLow({
	items,
	kitchen,
	onOpen,
}: {
	items: PantryItem[]
	kitchen: Kitchen
	onOpen: (item: PantryItem) => void
}) {
	const [open, setOpen] = useState(false)
	const listed = items.filter((item) => kitchen.lineOf(item)).length
	const Caret = open ? CaretUpIcon : CaretDownIcon

	return (
		<View className="bg-card border-border overflow-hidden rounded-xl border">
			<Pressable
				accessibilityRole="button"
				accessibilityState={{ expanded: open }}
				onPress={() => setOpen((now) => !now)}
				className="min-h-15 flex-row items-center gap-3 px-4 active:opacity-60"
			>
				<View className="flex-row">
					{items.slice(0, 3).map((item) => (
						<PantryPicture key={item.id} item={item} size={24} />
					))}
				</View>
				<View className="flex-1">
					<Text className="font-bold">{items.length} running low</Text>
					{listed ? (
						<Text className="text-muted-foreground text-xs font-semibold">
							{listed === items.length ? 'all' : listed} on your list
						</Text>
					) : null}
				</View>
				<Caret size={14} weight="bold" color={color.muted} />
			</Pressable>
			{open ? (
				<View className="border-border border-t">
					<ShortList items={items} kitchen={kitchen} onOpen={onOpen} />
				</View>
			) : null}
		</View>
	)
}

function Stretch({ label, children }: { label: string; children: ReactNode }) {
	return (
		<View className="gap-1">
			<Text
				accessibilityRole="header"
				className="text-muted-foreground py-1 text-sm font-bold"
			>
				{label}
			</Text>
			<View className="bg-card border-border overflow-hidden rounded-xl border">
				{children}
			</View>
		</View>
	)
}

function FoodRow({
	item,
	first,
	onOpen,
	onRemove,
}: {
	item: PantryItem
	first: boolean
	onOpen: () => void
	onRemove: () => void
}) {
	const days = daysWord(item.daysLeft)

	return (
		<SwipeRow says="gone" onSwipe={onRemove}>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`${item.name}${item.brand ? `, ${item.brand}` : ''}, ${leftOf(item)}, ${days}`}
				accessibilityActions={[{ name: 'delete', label: 'gone' }]}
				onAccessibilityAction={({ nativeEvent }) => {
					if (nativeEvent.actionName === 'delete') onRemove()
				}}
				onPress={onOpen}
				className={twMerge(
					'border-border bg-card min-h-14 flex-row items-center gap-3 px-4 py-2',
					!first && 'border-t',
				)}
			>
				<PantryPicture item={item} />
				<Text numberOfLines={1} className="flex-1">
					{item.name}
					{item.brand ? (
						<Text className="text-muted-foreground"> · {item.brand}</Text>
					) : null}
				</Text>
				{item.frozenAt ? (
					<SnowflakeIcon size={16} weight="bold" color={color.muted} />
				) : null}
				{item.quantity !== null && !getsMore(item) ? (
					<Text className="text-muted-foreground text-xs font-semibold">
						{item.quantity} left
					</Text>
				) : null}
				{item.daysLeft <= 1 ? (
					<Pill bad>{days}</Pill>
				) : (
					<Text className="text-muted-foreground text-xs font-semibold tabular-nums">
						{days}
					</Text>
				)}
			</Pressable>
		</SwipeRow>
	)
}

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
