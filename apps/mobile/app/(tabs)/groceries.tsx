import { shelved } from '@cocochef/shared/groceries/aisles'
import { stepShopping } from '@cocochef/shared/groceries/amounts'
import { groceryTextMax } from '@cocochef/shared/groceries/model'
import {
	byRecipe,
	useGroceryList,
	type GroceryItem,
	type Sorting,
} from '@cocochef/shared/groceries/use-grocery-list'
import { findInPantry } from '@cocochef/shared/pantry/foods'
import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { useKitchen } from '@cocochef/shared/pantry/use-kitchen'
import { byShortness } from '@cocochef/shared/pantry/words'
import { amountOf, withAmount } from '@cocochef/shared/recipes/ingredient-line'
import { Tabs } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import {
	CaretDownIcon,
	CaretRightIcon,
	CheckIcon,
	MinusIcon,
	PlusIcon,
	XIcon,
} from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { GroceryComposer } from '~/components/grocery-composer'
import { GroceryRow } from '~/components/grocery-row'
import { GroceryDetails, GrocerySharing } from '~/components/grocery-sheets'
import { Menu } from '~/components/menu'
import { ShortList } from '~/components/short-list'
import { Sprite } from '~/components/sprite'
import { Broken, Button, IconButton, Loading, Text } from '~/components/ui'
import {
	useGroceries,
	usePantryList,
	usePull,
	useRefresh,
	useWaiting,
} from '~/lib/kitchen'
import { color } from '~/lib/theme'

export default function Groceries() {
	const list = useGroceries()

	if (list.isPending) return <Loading />

	if (!list.data)
		return <Broken error={list.error} retry={() => void list.refetch()} />

	return <List saved={list.data} />
}

function List({ saved }: { saved: GroceryItem[] }) {
	const refresh = useRefresh('groceries', 'pantry')
	const headerHeight = useHeaderHeight()
	const list = useGroceryList(saved, refresh)
	const [editing, setEditing] = useState(false)
	const [adding, setAdding] = useState(false)
	const [sharing, setSharing] = useState(false)
	const [openId, setOpenId] = useState<string>()
	const { items, inCart, sorting } = list
	const open = items.find((item) => item.id === openId)

	const groups =
		!editing && sorting === 'recipe'
			? byRecipe(list.toFind)
			: shelved(editing ? items : list.toFind).map((aisle) => ({
					key: aisle.category as string,
					label: pantryCategoryLabels[aisle.category],
					items: aisle.items,
				}))

	const row = (item: GroceryItem, index: number) =>
		editing ? (
			<EditRow
				key={item.id}
				item={item}
				first={index === 0}
				onChange={(text) => list.rename(item, text)}
				onOpen={() => setOpenId(item.id)}
				onRemove={() => list.remove(item)}
			/>
		) : (
			<GroceryRow
				key={item.id}
				item={item}
				first={index === 0}
				fresh={item.id === list.fresh}
				also={
					sorting === 'recipe' && item.recipes.length > 1
						? item.recipes.map((recipe) => recipe.title).join(', ')
						: undefined
				}
				onCheck={(checked) => list.check(item, checked)}
				onRemove={() => list.remove(item)}
			/>
		)

	return (
		<KeyboardAvoidingView
			behavior="padding"
			keyboardVerticalOffset={headerHeight}
			className="flex-1"
		>
			<Tabs.Screen
				options={{
					headerRight: () =>
						editing ? (
							<Button
								quiet
								small
								className="mr-3 border-transparent"
								icon={CheckIcon}
								onPress={() => setEditing(false)}
							>
								done
							</Button>
						) : (
							<Menu
								label="list options"
								items={[
									...(items.length
										? [{ label: 'edit list', onPress: () => setEditing(true) }]
										: []),
									{ label: 'share list', onPress: () => setSharing(true) },
								]}
							/>
						),
				}}
			/>
			{inCart.length ? (
				<View className="bg-foreground/10 mx-4 h-1.5 overflow-hidden rounded-full">
					<View
						className="bg-kitchen-basil h-full rounded-full"
						style={{ width: `${(inCart.length / items.length) * 100}%` }}
					/>
				</View>
			) : null}
			<ScrollView
				className="flex-1"
				contentContainerClassName="p-4 pb-28"
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				refreshControl={usePull(refresh)}
			>
				{list.sortable && !editing ? (
					<SortSwitch sorting={sorting} onSort={list.setSorting} />
				) : null}
				{groups.map((group) => (
					<Box key={group.key} label={group.label} count={group.items.length}>
						{group.items.map(row)}
					</Box>
				))}
				{!editing && list.completed.length ? (
					<Box key="cart" label="in your cart" count={list.completed.length}>
						{list.completed.map(row)}
					</Box>
				) : null}
				{adding ? null : (
					<Pressable
						accessibilityRole="button"
						onPress={() => setAdding(true)}
						className="border-foreground/30 min-h-13 flex-row items-center gap-3 rounded-xl border border-dashed px-4 active:opacity-60"
					>
						<PlusIcon size={16} weight="bold" color={color.muted} />
						<Text className="text-muted-foreground">add grocery item</Text>
					</Pressable>
				)}
				{editing ? null : <RunningLow list={list} refresh={refresh} />}
			</ScrollView>
			{adding ? (
				<GroceryComposer onAdd={list.add} onClose={() => setAdding(false)} />
			) : inCart.length && !editing ? (
				<View className="border-foreground/30 bg-card absolute inset-x-4 bottom-4 flex-row items-center gap-3 rounded-xl border p-2 pl-4 shadow-md">
					<Text className="flex-1 text-sm font-semibold tabular-nums">
						{inCart.length} in your cart
					</Text>
					<Button icon={CheckIcon} onPress={list.clearTicked}>
						put away
					</Button>
				</View>
			) : null}
			{open ? (
				<GroceryDetails
					key={open.id}
					item={open}
					onRename={(text) => list.rename(open, text)}
					onBrand={(brand) => list.brand(open, brand)}
					onRemove={() => {
						setOpenId(undefined)
						list.remove(open)
					}}
					onClose={() => setOpenId(undefined)}
				/>
			) : null}
			{sharing ? <GrocerySharing onClose={() => setSharing(false)} /> : null}
		</KeyboardAvoidingView>
	)
}

// What the pantry says is low or out that isn't on the list yet.
function RunningLow({
	list,
	refresh,
}: {
	list: ReturnType<typeof useGroceryList>
	refresh: () => Promise<void>
}) {
	const kitchen = useKitchen({
		saved: usePantryList().data ?? [],
		waiting: useWaiting(),
		refresh,
	})

	const short = byShortness(kitchen.kept).filter(
		(item) =>
			!kitchen.lineOf(item) &&
			!list.toFind.some((line) => findInPantry(line.text, [item])),
	)

	if (!short.length) return null

	return (
		<View className="gap-1 pt-6">
			<Text
				accessibilityRole="header"
				className="text-muted-foreground py-1 text-sm font-bold"
			>
				running low at home
			</Text>
			<View className="border-border bg-card overflow-hidden rounded-xl border">
				<ShortList
					items={short}
					kitchen={kitchen}
					// Shown on the list at the tap, not once the server has it.
					onAdd={(item) => list.add(item.name)}
				/>
			</View>
		</View>
	)
}

const sorts: { value: Sorting; label: string }[] = [
	{ value: 'aisle', label: 'by aisle' },
	{ value: 'recipe', label: 'by recipe' },
]

function SortSwitch({
	sorting,
	onSort,
}: {
	sorting: Sorting
	onSort: (sorting: Sorting) => void
}) {
	return (
		<View className="mb-3 flex-row justify-center gap-6">
			{sorts.map(({ value, label }) => (
				<Pressable
					key={value}
					accessibilityRole="button"
					accessibilityState={{ selected: sorting === value }}
					hitSlop={6}
					onPress={() => onSort(value)}
					className={twMerge(
						'min-h-9 justify-center border-b-2 border-transparent',
						sorting === value && 'border-foreground',
					)}
				>
					<Text
						className={twMerge(
							'text-sm font-semibold',
							sorting === value ? 'font-bold' : 'text-muted-foreground',
						)}
					>
						{label}
					</Text>
				</Pressable>
			))}
		</View>
	)
}

// An aisle, a recipe, or the cart. Its name folds it away.
function Box({
	label,
	count,
	children,
}: {
	label: string
	count: number
	children: ReactNode
}) {
	const [open, setOpen] = useState(true)
	const Caret = open ? CaretDownIcon : CaretRightIcon

	return (
		<View className="pb-5">
			<Pressable
				accessibilityRole="header"
				accessibilityState={{ expanded: open }}
				onPress={() => setOpen((now) => !now)}
				className="min-h-11 flex-row items-center gap-2"
			>
				<Text
					numberOfLines={1}
					className="text-muted-foreground shrink text-sm font-bold"
				>
					{open ? label : `${label} · ${count}`}
				</Text>
				<Caret size={12} weight="bold" color={color.muted} />
			</Pressable>
			{open ? (
				<View className="border-border bg-card overflow-hidden rounded-xl border">
					{children}
				</View>
			) : null}
		</View>
	)
}

// One item to change: its name opens the rest of it, its amount steps in
// place, and a cross takes it off.
function EditRow({
	item,
	first,
	onChange,
	onOpen,
	onRemove,
}: {
	item: GroceryItem
	first: boolean
	onChange: (text: string) => void
	onOpen: () => void
	onRemove: () => void
}) {
	const amount = amountOf(item.text)
	const name = amount ? amount.rest : item.text

	const step = (by: 1 | -1) => {
		const next = stepShopping(item.text, by)

		if (next.length <= groceryTextMax) onChange(next)
	}

	return (
		<View
			className={twMerge(
				'border-border min-h-15 flex-row items-center gap-2 py-1.5 pl-3',
				!first && 'border-t',
			)}
		>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`change ${item.text}`}
				onPress={onOpen}
				className="min-h-11 flex-1 flex-row items-center gap-3 active:opacity-60"
			>
				<Sprite look={ingredientItemLook(item.text)} />
				<View className="flex-1">
					<Text numberOfLines={2}>{name}</Text>
					{item.recipes.length ? (
						<Text
							numberOfLines={1}
							className="text-muted-foreground text-xs font-semibold"
						>
							for {item.recipes.map((recipe) => recipe.title).join(', ')}
						</Text>
					) : null}
				</View>
			</Pressable>
			<View className="border-input flex-row items-center rounded-md border">
				<IconButton
					icon={MinusIcon}
					size={14}
					label={`less ${name}`}
					disabled={!amount}
					onPress={() => step(-1)}
				/>
				<Text className="min-w-9 text-center text-sm font-bold tabular-nums">
					{amount ? withAmount(amount.quantity, amount.unit, '').trim() : '–'}
				</Text>
				<IconButton
					icon={PlusIcon}
					size={14}
					label={`more ${name}`}
					onPress={() => step(1)}
				/>
			</View>
			<IconButton
				icon={XIcon}
				size={16}
				label={`remove ${item.text}`}
				tint={color.muted}
				onPress={onRemove}
			/>
		</View>
	)
}
