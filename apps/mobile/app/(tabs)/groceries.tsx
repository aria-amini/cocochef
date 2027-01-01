import { useShopDone } from '@cocochef/shared/cooking/shopped-dinners'
import {
	useDinnerFood,
	type Missing,
} from '@cocochef/shared/cooking/use-dinner-food'
import type { Planned } from '@cocochef/shared/cooking/use-in-progress-row'
import {
	useInProgress,
	usePlanWrites,
} from '@cocochef/shared/cooking/use-plans'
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
import {
	ingredientItemLook,
	resolveSpriteLook,
} from '@cocochef/shared/pantry/sprites'
import { useKitchen } from '@cocochef/shared/pantry/use-kitchen'
import { byShortness } from '@cocochef/shared/pantry/words'
import { amountOf, withAmount } from '@cocochef/shared/recipes/ingredient-line'
import { Tabs, useNavigation, useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import {
	CaretDownIcon,
	CaretRightIcon,
	CheckIcon,
	CookingPotIcon,
	MinusIcon,
	PlusIcon,
	XIcon,
} from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import {
	Alert,
	KeyboardAvoidingView,
	Pressable,
	ScrollView,
	View,
} from 'react-native'
import { twMerge } from 'tailwind-merge'

import { GroceryComposer } from '~/components/grocery-composer'
import { GroceryRow } from '~/components/grocery-row'
import { GroceryDetails, GrocerySharing } from '~/components/grocery-sheets'
import { Menu } from '~/components/menu'
import { RecipePicture } from '~/components/recipe-picture'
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
import { toast } from '~/shims/toast'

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
	const navigation = useNavigation()
	const list = useGroceryList(saved, refresh)
	const [editing, setEditing] = useState(false)
	const [adding, setAdding] = useState(false)
	const [sharing, setSharing] = useState(false)
	const [openId, setOpenId] = useState<string>()
	const { items, inCart, sorting } = list
	const plans = useInProgress(true).data ?? []
	const missing = useDinnerFood(plans, list)
	const { finish, ending, ready } = useShopDone(plans, list)
	const router = useRouter()

	// With nothing left to buy or to cook, home says what's next.
	const done = async () => {
		if ((await finish()) && navigation.isFocused()) router.navigate('/')
	}

	const askToClear = () =>
		Alert.alert(
			'clear the whole list?',
			`${items.length === 1 ? 'the one item on it comes off' : `all ${items.length} items come off`}${inCart.length ? ', and what you ticked won’t go in your pantry' : ''}.`,
			[
				{ text: 'keep it', style: 'cancel' },
				{ text: 'clear all', style: 'destructive', onPress: list.clearAll },
			],
		)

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
								small
								className="mr-3"
								icon={CheckIcon}
								onPress={() => setEditing(false)}
							>
								done
							</Button>
						) : (
							<Menu
								label="list options"
								tint={color.frameInk}
								items={[
									...(items.length
										? [{ label: 'edit list', onPress: () => setEditing(true) }]
										: []),
									{ label: 'share list', onPress: () => setSharing(true) },
									...(items.length
										? [
												{
													label: 'clear all',
													danger: true,
													onPress: askToClear,
												},
											]
										: []),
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
				{editing ? null : <ReadyToCook dinners={ready} />}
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
				{editing ? null : (
					<>
						<MissingFood
							missing={missing}
							leads={!items.length}
							onAdd={list.addFor}
						/>
						<RunningLow list={list} missing={missing} refresh={refresh} />
					</>
				)}
			</ScrollView>
			{adding ? (
				<GroceryComposer onAdd={list.add} onClose={() => setAdding(false)} />
			) : inCart.length && !editing ? (
				<View className="border-foreground/30 bg-card absolute inset-x-4 bottom-4 flex-row items-center gap-3 rounded-xl border p-2 pl-4 shadow-md">
					<Text className="flex-1 text-sm font-semibold tabular-nums">
						{inCart.length} ticked
					</Text>
					<Button disabled={ending} onPress={() => void done()}>
						done shopping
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

// What a shop just finished was for, now that its food is home: one dinner to
// start, or several to pick from at home.
function ReadyToCook({ dinners }: { dinners: readonly Planned[] }) {
	const plans = usePlanWrites()
	const router = useRouter()
	const [only, ...others] = dinners

	if (!only) return null

	const cook = () => {
		void plans
			.start(only.recipeId)
			.catch(() => toast.error("couldn't save that — try again"))
		router.push({ pathname: '/recipe/[id]', params: { id: only.recipeId } })
	}

	return (
		<View
			accessibilityLiveRegion="polite"
			className="bg-card border-border mb-4 gap-3 rounded-xl border p-3"
		>
			<View className="flex-row items-center gap-3">
				{others.length ? null : (
					<RecipePicture
						id={only.recipeId}
						title={only.title}
						imageUrl={only.imageUrl}
						glyph={26}
						className="size-14"
					/>
				)}
				<View className="flex-1">
					<Text numberOfLines={2} className="leading-tight font-bold">
						{others.length
							? `${dinners.length} dinners`
							: only.title.toLowerCase()}
					</Text>
					<Text className="text-muted-foreground text-sm">
						{others.length ? 'have all their food' : 'has all its food'}
					</Text>
				</View>
			</View>
			{others.length ? (
				<Button onPress={() => router.navigate('/')}>see your dinners</Button>
			) : (
				<Button icon={CookingPotIcon} onPress={cook}>
					start cooking
				</Button>
			)}
		</View>
	)
}

// The rest of what the dinners in progress need, each a tap from the list.
function MissingFood({
	missing,
	leads,
	onAdd,
}: {
	missing: readonly Missing[]
	leads: boolean
	onAdd: (foods: readonly Missing[]) => void
}) {
	const lacking = missing.filter((food) => !food.covered)

	if (!lacking.length) return null

	const titles = [
		...new Set(
			lacking.flatMap((food) => food.recipes.map(({ title }) => title)),
		),
	]

	return (
		<View className="gap-2 pt-6">
			<Text
				accessibilityRole="header"
				numberOfLines={1}
				className="text-muted-foreground text-sm font-bold"
			>
				{titles.length === 1
					? `for ${titles[0]?.toLowerCase()}`
					: 'for your dinners'}
			</Text>
			<View className="flex-row flex-wrap gap-2">
				{lacking.length > 1 ? (
					<Button quiet={!leads} icon={PlusIcon} onPress={() => onAdd(missing)}>
						{`add all ${lacking.length}`}
					</Button>
				) : null}
				{lacking.map((food) => (
					<Pressable
						key={food.key}
						accessibilityRole="button"
						accessibilityLabel={`add ${food.name} to your list`}
						onPress={() => onAdd([food])}
						className="border-foreground/30 min-h-12 max-w-full flex-row items-center gap-2 rounded-md border border-dashed px-3 active:opacity-60"
					>
						<Sprite look={resolveSpriteLook(food.name)} size={24} />
						<Text
							numberOfLines={1}
							className="text-muted-foreground shrink text-sm font-semibold"
						>
							{food.onto ? `more ${food.name}` : food.name}
						</Text>
					</Pressable>
				))}
			</View>
		</View>
	)
}

// What the pantry says is low or out that isn't on the list yet.
function RunningLow({
	list,
	missing,
	refresh,
}: {
	list: ReturnType<typeof useGroceryList>
	missing: readonly Missing[]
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
			// Not offered twice, when a dinner needs it too.
			!missing.some((food) => findInPantry(food.text, [item])) &&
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
