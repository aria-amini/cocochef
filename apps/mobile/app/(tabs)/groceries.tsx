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
import { unsentWords } from '@cocochef/shared/groceries/added'
import { shelved } from '@cocochef/shared/groceries/aisles'
import {
	clearAllWords,
	forSeveral,
	listTitle,
} from '@cocochef/shared/groceries/line-words'
import {
	byRecipe,
	useGroceryList,
	type GroceryItem,
	type Sorting,
} from '@cocochef/shared/groceries/use-grocery-list'
import { findInPantry } from '@cocochef/shared/pantry/foods'
import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import { useKitchen } from '@cocochef/shared/pantry/use-kitchen'
import { byShortness } from '@cocochef/shared/pantry/words'
import { Tabs, useNavigation, useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { CookingPotIcon, ExportIcon, PlusIcon } from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import { Alert, KeyboardAvoidingView, Pressable, View } from 'react-native'
import Animated, { useAnimatedRef } from 'react-native-reanimated'
import { twMerge } from 'tailwind-merge'

import { TabName } from '~/components/app-name'
import { GroceryComposer } from '~/components/grocery-composer'
import { GroceryRow } from '~/components/grocery-row'
import { GroceryDetails, GrocerySharing } from '~/components/grocery-sheets'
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
import { useReveal } from '~/lib/reveal'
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
	const [adding, setAdding] = useState(false)
	const [sharing, setSharing] = useState(false)
	const [openId, setOpenId] = useState<string>()
	const [editId, setEditId] = useState<string>()
	const scroller = useAnimatedRef<Animated.ScrollView>()
	const { items, inCart, sorting } = list
	// A row can go while it's being changed.
	const editing = items.some((item) => item.id === editId)
	const { onScroll } = useReveal(scroller, editing)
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
			clearAllWords(items.length, inCart.length),
			[
				{ text: 'keep it', style: 'cancel' },
				{ text: 'clear all', style: 'destructive', onPress: list.clearAll },
			],
		)

	const open = items.find((item) => item.id === openId)

	const sayFor = forSeveral(items)

	// What is ticked stays where it is.
	const groups =
		sorting === 'recipe'
			? byRecipe(items)
			: shelved(items).map((aisle) => ({
					key: aisle.category as string,
					label: pantryCategoryLabels[aisle.category],
					items: aisle.items,
				}))

	const row = (item: GroceryItem, index: number) => (
		<GroceryRow
			key={item.id}
			item={item}
			first={index === 0}
			fresh={item.id === list.fresh}
			// Under a recipe's own name, it's said already.
			sayFor={sayFor && (sorting === 'aisle' || item.recipes.length > 1)}
			onCheck={(checked) => list.check(item, checked)}
			editing={item.id === editId}
			onEdit={() => setEditId(item.id)}
			onEdited={() => setEditId((now) => (now === item.id ? undefined : now))}
			onChange={(text) => list.rename(item, text)}
			onUnits={() => setOpenId(item.id)}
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
					headerLeft: () => (
						<TabName>
							{listTitle(items.length - inCart.length, inCart.length)}
						</TabName>
					),
					// Only once there's a list to clear or share.
					headerRight: () =>
						items.length ? (
							<View className="mr-2 flex-row items-center">
								<Pressable
									accessibilityRole="button"
									onPress={askToClear}
									className="min-h-11 justify-center px-2 active:opacity-60"
								>
									<Text className="text-frame-foreground text-sm font-semibold">
										clear all
									</Text>
								</Pressable>
								<IconButton
									icon={ExportIcon}
									label="share list"
									tint={color.frameInk}
									onPress={() => setSharing(true)}
								/>
							</View>
						) : null,
				}}
			/>
			{inCart.length ? (
				<View className="bg-foreground/10 mx-6 mt-4 h-1.5 overflow-hidden rounded-full">
					<View
						className="bg-kitchen-basil h-full rounded-full"
						style={{ width: `${(inCart.length / items.length) * 100}%` }}
					/>
				</View>
			) : null}
			<Animated.ScrollView
				ref={scroller}
				onScroll={onScroll}
				scrollEventThrottle={16}
				className="flex-1"
				contentContainerClassName="px-6 pt-6 pb-28"
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				refreshControl={usePull(refresh)}
			>
				{list.unsent ? (
					<Text
						accessibilityLiveRegion="polite"
						className="text-muted-foreground mb-3 text-sm font-semibold"
					>
						{unsentWords(list.unsent)}
					</Text>
				) : null}
				<ReadyToCook dinners={ready} />
				{list.sortable ? (
					<SortSwitch sorting={sorting} onSort={list.setSorting} />
				) : null}
				{groups.map((group) => (
					<Aisle key={group.key} label={group.label}>
						{group.items.map(row)}
					</Aisle>
				))}
				{adding ? null : (
					<Pressable
						accessibilityRole="button"
						onPress={() => setAdding(true)}
						className="border-foreground/30 min-h-15 flex-row items-center gap-3.5 rounded-xl border border-dashed px-4 active:opacity-60"
					>
						<PlusIcon size={20} weight="bold" color={color.muted} />
						<Text className="text-muted-foreground text-lg">add something</Text>
					</Pressable>
				)}
				<MissingFood
					missing={missing}
					leads={!items.length}
					onAdd={list.addFor}
				/>
				<RunningLow list={list} missing={missing} refresh={refresh} />
			</Animated.ScrollView>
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
			<Text accessibilityRole="header" numberOfLines={1} className="font-bold">
				{titles.length === 1
					? `for ${titles[0]?.toLowerCase()}`
					: 'for your dinners'}
			</Text>
			<View className="flex-row flex-wrap gap-2">
				{lacking.length > 1 ? (
					<Button soft={!leads} icon={PlusIcon} onPress={() => onAdd(missing)}>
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

// An aisle, or a recipe.
const Aisle = ({ label, children }: { label: string; children: ReactNode }) => (
	<View className="pb-5">
		<Text
			accessibilityRole="header"
			numberOfLines={1}
			className="text-muted-foreground font-bold"
		>
			{label}
		</Text>
		{children}
	</View>
)
