import { categorizeIngredient } from '@cocochef/shared/pantry/catalog'
import { type PantryShelf, pantryShelves } from '@cocochef/shared/pantry/kinds'
import { shelvesToShow } from '@cocochef/shared/pantry/shelves'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import {
	useKitchen,
	type Kitchen,
	type NewFood,
	type PantryItem,
} from '@cocochef/shared/pantry/use-kitchen'
import { Stack, useLocalSearchParams } from 'expo-router'
import {
	CaretDownIcon,
	CaretUpIcon,
	DropIcon,
	GrainsIcon,
	JarIcon,
	PackageIcon,
	PepperIcon,
	PlusIcon,
	SnowflakeIcon,
	ThermometerColdIcon,
	XIcon,
	type Icon,
} from 'phosphor-react-native'
import { useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { PantryDetails, PantryPicture } from '~/components/pantry-item'
import { Pill } from '~/components/short-list'
import { Sprite } from '~/components/sprite'
import { Broken, Button, Field, Loading, Text } from '~/components/ui'
import { usePantryList, useRefresh, useWaiting } from '~/lib/kitchen'
import { color } from '~/lib/theme'

export default function Food() {
	const pantry = usePantryList()

	if (pantry.isPending) return <Loading />

	if (!pantry.data)
		return <Broken error={pantry.error} retry={() => void pantry.refetch()} />

	return <Shelves saved={pantry.data} />
}

const shelfIcons: Record<PantryShelf['id'], Icon> = {
	fridge: ThermometerColdIcon,
	freezer: SnowflakeIcon,
	sauces: DropIcon,
	dry: GrainsIcon,
	cans: JarIcon,
	spices: PepperIcon,
	other: PackageIcon,
}

const toggled = (now: ReadonlySet<string>, id: string) => {
	const next = new Set(now)

	if (!next.delete(id)) next.add(id)

	return next
}

// The kitchen's shelves: what's kept, solid, and what the catalog offers,
// dashed. A solid food opens its details; a dashed one is added at a tap.
// Editing takes food off.
function Shelves({ saved }: { saved: PantryItem[] }) {
	const kitchen = useKitchen({
		saved,
		waiting: useWaiting(),
		refresh: useRefresh('pantry', 'groceries'),
	})

	// Come to add a food, it's typed right away.
	const { find } = useLocalSearchParams<{ find?: string }>()
	const [query, setQuery] = useState('')
	const [editing, setEditing] = useState(false)
	// Shelves opened to their food, all of them to begin with; and shelves showing
	// all the catalog offers.
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(
		() => new Set(pantryShelves.map((shelf) => shelf.id)),
	)

	const [full, setFull] = useState<ReadonlySet<string>>(new Set())
	const [openId, setOpenId] = useState<string>()
	const open = kitchen.items.find((item) => item.id === openId)
	const searching = query !== ''

	const { places, toAdd } = shelvesToShow({
		kept: kitchen.kept,
		adding: kitchen.adding,
		query,
		editing,
		full,
	})

	function keepTyped() {
		if (!toAdd) return
		kitchen.keep({ name: toAdd, category: categorizeIngredient(toAdd) })
		setQuery('')
	}

	return (
		<KeyboardAvoidingView behavior="padding" className="flex-1">
			<Stack.Screen
				options={{
					title: 'all your food',
					headerRight: () => (
						<Button small onPress={() => setEditing((now) => !now)}>
							{editing ? 'done' : 'edit'}
						</Button>
					),
				}}
			/>
			<ScrollView
				contentContainerClassName="gap-3 p-4 pb-24"
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
			>
				{editing ? (
					<Text className="text-muted-foreground text-sm">
						tap what you no longer keep
					</Text>
				) : null}
				<Field
					autoFocus={!!find}
					accessibilityLabel="find or add a food"
					placeholder="find or add a food"
					value={query}
					onChangeText={setQuery}
					onSubmitEditing={keepTyped}
					clearButtonMode="while-editing"
					autoCapitalize="none"
					autoCorrect={false}
					maxLength={80}
					returnKeyType="done"
				/>
				{places.map(({ place, shelves }) => (
					<View key={place} className="gap-2">
						<Text
							accessibilityRole="header"
							className="text-muted-foreground pt-2 text-sm font-bold"
						>
							{place}
						</Text>
						{shelves.map((shelf) => {
							const isOpen = searching || expanded.has(shelf.id)
							const Mark = shelfIcons[shelf.id]
							const Caret = isOpen ? CaretUpIcon : CaretDownIcon

							return (
								<View
									key={shelf.id}
									className="bg-card border-border overflow-hidden rounded-xl border"
								>
									<Pressable
										accessibilityRole="button"
										accessibilityState={{ expanded: isOpen }}
										disabled={searching}
										onPress={() => setExpanded((now) => toggled(now, shelf.id))}
										className="min-h-14 flex-row items-center gap-3 px-4 active:opacity-60"
									>
										<Mark
											size={20}
											weight="bold"
											color={shelf.bare ? color.muted : color.ink}
										/>
										<Text
											className={twMerge(
												'flex-1 font-bold',
												shelf.bare && 'text-muted-foreground',
											)}
										>
											{shelf.label}
										</Text>
										{shelf.short && !isOpen ? (
											<Pill bad={shelf.short.out}>{shelf.short.label}</Pill>
										) : null}
										{searching ? null : (
											<Caret size={14} weight="bold" color={color.muted} />
										)}
									</Pressable>
									{isOpen ? (
										<View className="gap-3 px-3 pb-3">
											{shelf.bare ? null : (
												<View className="flex-row flex-wrap justify-between gap-y-2">
													{shelf.items.map((item) => (
														<KeptTile
															key={item.id}
															item={item}
															kitchen={kitchen}
															editing={editing}
															onOpen={() => setOpenId(item.id)}
														/>
													))}
													{shelf.pending.map((food) => (
														<AddedTile key={food.name} food={food} />
													))}
												</View>
											)}
											{shelf.offered.length ? (
												<View className="flex-row flex-wrap gap-1.5">
													{shelf.offered.map((food) => (
														<Pressable
															key={food.name}
															accessibilityRole="button"
															accessibilityLabel={`add ${food.name}`}
															onPress={() => kitchen.keep(food)}
															className="border-foreground/30 min-h-10 flex-row items-center gap-1 rounded-md border border-dashed px-2.5 active:opacity-60"
														>
															<PlusIcon
																size={12}
																weight="bold"
																color={color.muted}
															/>
															<Text className="text-muted-foreground text-sm font-semibold">
																{food.name}
															</Text>
														</Pressable>
													))}
													{shelf.more ? (
														<Button
															quiet
															small
															className="min-h-10 border-transparent"
															onPress={() =>
																setFull((now) => new Set(now).add(shelf.id))
															}
														>
															more
														</Button>
													) : null}
												</View>
											) : null}
										</View>
									) : null}
								</View>
							)
						})}
					</View>
				))}
				{toAdd ? (
					<Pressable
						accessibilityRole="button"
						onPress={keepTyped}
						className="border-foreground/40 min-h-12 flex-row items-center gap-2 rounded-md border border-dashed px-3 active:opacity-60"
					>
						<PlusIcon size={16} weight="bold" color={color.ink} />
						<Text className="text-sm font-semibold">add “{toAdd}”</Text>
					</Pressable>
				) : null}
			</ScrollView>
			{open ? (
				<PantryDetails
					key={open.id}
					item={open}
					kitchen={kitchen}
					onClose={() => setOpenId(undefined)}
				/>
			) : null}
		</KeyboardAvoidingView>
	)
}

const tile =
	'border-border bg-card min-h-15 w-[49%] flex-row items-center gap-2 rounded-md border p-2'

// A kept food, with what's short and whether it's listed under its name.
// Editing, a cross says a tap takes it off.
function KeptTile({
	item,
	kitchen,
	editing,
	onOpen,
}: {
	item: PantryItem
	kitchen: Kitchen
	editing: boolean
	onOpen: () => void
}) {
	const short = item.level === 'plenty' ? undefined : item.level
	const listed = !!kitchen.lineOf(item)

	const notes = [item.brand, short, listed ? 'on your list' : undefined].filter(
		Boolean,
	)

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={
				editing ? `remove ${item.name}` : [item.name, ...notes].join(', ')
			}
			onPress={() => (editing ? kitchen.remove(item) : onOpen())}
			className={twMerge(tile, 'active:opacity-60')}
		>
			<PantryPicture item={item} size={32} />
			<View className="flex-1 gap-0.5">
				<Text numberOfLines={2} className="text-sm font-semibold">
					{item.name}
				</Text>
				{notes.length ? (
					<View className="flex-row flex-wrap items-center gap-1.5">
						{item.brand ? (
							<Text
								numberOfLines={1}
								className="text-muted-foreground shrink text-xs font-semibold"
							>
								{item.brand}
							</Text>
						) : null}
						{short ? <Pill bad={short === 'out'}>{short}</Pill> : null}
						{listed ? (
							<Text className="text-muted-foreground text-xs font-semibold">
								on list
							</Text>
						) : null}
					</View>
				) : null}
			</View>
			{item.frozenAt ? (
				<SnowflakeIcon size={14} weight="bold" color={color.muted} />
			) : null}
			{editing ? <XIcon size={16} weight="bold" color={color.muted} /> : null}
		</Pressable>
	)
}

// A food just kept: solid while the server catches up.
const AddedTile = ({ food }: { food: NewFood }) => (
	<View className={tile}>
		<Sprite
			look={resolveSpriteLook(food.name, null, food.category)}
			size={32}
		/>
		<Text numberOfLines={2} className="flex-1 text-sm font-semibold">
			{food.name}
		</Text>
	</View>
)
