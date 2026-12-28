import {
	foundLimit,
	hostOf,
	optionKey,
	recipeNote,
	useFinder,
	type FinderFilters,
	type FinderOption,
} from '@cocochef/shared/discover/use-finder'
import { useRouter } from 'expo-router'
import {
	LinkSimpleIcon,
	MagnifyingGlassIcon,
	PlusIcon,
	StarIcon,
	XIcon,
} from 'phosphor-react-native'
import { useState, type ReactElement, type Ref } from 'react'
import {
	ActivityIndicator,
	FlatList,
	Pressable,
	TextInput,
	View,
} from 'react-native'

import type { FoundRecipe } from '@/lib/discover/server'
import { importRecipe } from '@/lib/import/server'
import { FilterRow } from '~/components/filters'
import { RecipeTags } from '~/components/marks'
import { RecipePicture } from '~/components/recipe-picture'
import { SaveChip } from '~/components/save-chip'
import { Text } from '~/components/ui'
import { usePull, useRefresh } from '~/lib/kitchen'
import { useMounted } from '~/lib/mounted'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

type Item =
	| { key: string; label: string }
	| { key: string; option: FinderOption }

const compact = new Intl.NumberFormat('en', { notation: 'compact' })

// Finding something to cook: any recipe by its name or what's in it, or a
// link to bring one in. It is a screen's whole list, with what the screen
// leads with above the box.
export function Finder({
	header,
	refresh,
	onUse,
	initial = '',
	focus = false,
	listRef,
}: {
	header?: ReactElement
	refresh?: () => Promise<unknown>
	// Given, a recipe picked starts the one being written.
	onUse?: (recipe: { id: string; url?: string | undefined }) => Promise<void>
	// What the box already holds.
	initial?: string
	focus?: boolean
	listRef?: Ref<FlatList<Item>>
}) {
	const router = useRouter()
	const [value, setValue] = useState(initial)
	const [filters, setFilters] = useState<FinderFilters>({ picks: {} })
	const [shown, setShown] = useState(foundLimit)

	const open = (id: string) =>
		router.push({ pathname: '/recipe/[id]', params: { id } })

	const refreshShelf = useRefresh(
		'shelf',
		'recipe',
		'pantry',
		'plans',
		'groceries',
	)
	const mounted = useMounted()

	const finder = useFinder({
		value,
		filters,
		setFilters: (next) => {
			setShown(foundLimit)
			setFilters(next)
		},
		shown,
		canWrite: !onUse,
		onShelfChange: refreshShelf,
		onOpen: open,
	})

	const { options, sections, busy, run } = finder
	const pull = usePull(refresh ?? (async () => {}))

	const items: Item[] = sections.flatMap(({ label, from, to }) => [
		// A list alone needs no name; only side by side are lists told apart.
		...(sections.length > 1 && label ? [{ key: label, label }] : []),
		...options
			.slice(from, to)
			.map((option) => ({ key: optionKey(option), option })),
	])

	const pick = (option: FinderOption) =>
		void run(optionKey(option), async () => {
			switch (option.kind) {
				case 'recipe': {
					const id = await finder.recipeIdFor(option.recipe)

					// Closed before the page was read: nothing was picked.
					if (!mounted()) return

					if (onUse) await onUse({ id, url: option.recipe.url })
					else open(id)

					return
				}

				case 'link': {
					const recipe = await importRecipe({
						data: { url: option.url, keep: !onUse },
					})

					if (!onUse) void refreshShelf()

					if (!mounted()) return

					if (onUse) {
						await onUse({ id: recipe.id, url: option.url })

						return
					}

					toast(`${recipe.title} is on your shelf`)
					setValue('')
					open(recipe.id)

					return
				}

				case 'write':
					router.push({
						pathname: '/new',
						params: { title: option.title.slice(0, 120) },
					})
			}
		})

	const box = (
		<View className="gap-3 pb-2">
			{/* Typing brings what is found up under the box. */}
			{value ? null : header}
			<View className="border-input bg-card min-h-13 flex-row items-center gap-2.5 rounded-xl border px-4">
				{finder.url ? (
					<LinkSimpleIcon size={20} weight="bold" color={color.ink} />
				) : (
					<MagnifyingGlassIcon size={20} weight="bold" color={color.ink} />
				)}
				<TextInput
					accessibilityLabel="find a recipe"
					placeholder="search, or paste a link"
					placeholderTextColor={color.muted}
					value={value}
					autoFocus={focus}
					onChangeText={(next) => {
						setShown(foundLimit)
						setValue(next)
						finder.setError(undefined)
					}}
					onSubmitEditing={() => {
						const [first] = options

						// Return brings in a link, or writes what nothing is called.
						if (first && first.kind !== 'recipe') pick(first)
					}}
					autoCapitalize="none"
					autoCorrect={false}
					returnKeyType="search"
					maxLength={2000}
					className="text-foreground min-h-12 flex-1 text-base font-semibold"
				/>
				{value ? (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="clear the search"
						hitSlop={12}
						onPress={() => setValue('')}
					>
						<XIcon size={16} weight="bold" color={color.muted} />
					</Pressable>
				) : null}
			</View>
			{finder.url ? null : (
				<FilterRow
					groups={finder.groups}
					sort={finder.sort}
					onSort={finder.setSort}
				/>
			)}
			{finder.error ? (
				<Text accessibilityRole="alert" className="text-sm font-semibold">
					{finder.error}
				</Text>
			) : null}
			{finder.status || finder.hidden ? (
				<Text className="text-muted-foreground text-sm font-semibold">
					{finder.status ?? 'nothing here matches these filters'}
				</Text>
			) : null}
		</View>
	)

	return (
		<FlatList
			ref={listRef ?? null}
			data={items}
			keyExtractor={(item) => item.key}
			ListHeaderComponent={box}
			ListFooterComponent={
				finder.loading && !options.length ? (
					<View className="py-10">
						<ActivityIndicator color={color.muted} />
					</View>
				) : undefined
			}
			renderItem={({ item }) =>
				'label' in item ? (
					<Text
						accessibilityRole="header"
						className="pt-3 pb-1 text-sm font-bold"
					>
						{item.label}
					</Text>
				) : (
					<Row
						option={item.option}
						busy={busy === item.key}
						off={busy !== undefined}
						saved={
							item.option.kind === 'recipe' &&
							finder.isSaved(item.option.recipe)
						}
						onPress={() => pick(item.option)}
						onSave={
							onUse
								? undefined
								: (recipe) =>
										finder.isSaved(recipe)
											? finder.unsave(recipe)
											: finder.save(recipe)
						}
					/>
				)
			}
			onEndReached={() => {
				if (finder.more) setShown((count) => count + foundLimit)
			}}
			onEndReachedThreshold={0.6}
			contentContainerClassName="p-4 pb-10"
			keyboardShouldPersistTaps="handled"
			keyboardDismissMode="on-drag"
			{...(refresh ? { refreshControl: pull } : {})}
		/>
	)
}

function Row({
	option,
	busy,
	off,
	saved,
	onPress,
	onSave,
}: {
	option: FinderOption
	busy: boolean
	// Something is under way, here or on another row.
	off: boolean
	saved: boolean
	onPress: () => void
	onSave?: ((recipe: FoundRecipe) => void) | undefined
}) {
	if (option.kind !== 'recipe') {
		const link = option.kind === 'link'
		const Mark = link ? LinkSimpleIcon : PlusIcon

		return (
			<Pressable
				accessibilityRole="button"
				disabled={off}
				onPress={onPress}
				className="border-border bg-card min-h-16 flex-row items-center gap-3 rounded-xl border px-3 active:opacity-60"
			>
				<View
					className={`size-10 items-center justify-center rounded-md ${link ? 'bg-kitchen-basil/25' : 'bg-kitchen-eggplant/15'}`}
				>
					{busy ? (
						<ActivityIndicator color={color.ink} />
					) : (
						<Mark size={18} weight="bold" color={color.ink} />
					)}
				</View>
				<View className="flex-1">
					<Text numberOfLines={1} className="font-semibold">
						{link ? 'import this recipe' : `write “${option.title}”`}
					</Text>
					<Text
						numberOfLines={1}
						className="text-muted-foreground text-xs font-semibold"
					>
						{link
							? busy
								? 'grabbing the page — some sites make us knock twice'
								: hostOf(option.url)
							: 'start blank'}
					</Text>
				</View>
			</Pressable>
		)
	}

	const { recipe } = option
	const { rating } = recipe
	const note = recipeNote(recipe)

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={[
				recipe.title,
				note,
				rating ? `rated ${rating.value.toFixed(1)}` : 'not rated yet',
			].join(', ')}
			disabled={off}
			onPress={onPress}
			className="flex-row gap-3 py-2 active:opacity-60"
		>
			<View className="relative">
				<RecipePicture
					id={recipe.recipeId}
					title={recipe.title}
					imageUrl={recipe.imageUrl}
					className="size-24"
				/>
				{busy ? (
					<View className="bg-background/60 absolute inset-0 items-center justify-center rounded-xl">
						<ActivityIndicator color={color.ink} />
					</View>
				) : onSave ? (
					<SaveChip
						title={recipe.title}
						saved={saved}
						busy={off}
						onPress={() => onSave(recipe)}
					/>
				) : null}
			</View>
			<View className="flex-1 gap-1">
				<View className="flex-row gap-3">
					<Text numberOfLines={2} className="flex-1 font-bold">
						{recipe.title.toLowerCase()}
					</Text>
					{rating ? (
						<View className="items-end">
							<View className="flex-row items-center gap-1">
								<StarIcon size={13} weight="fill" color={color.yolk} />
								<Text className="font-bold tabular-nums">
									{rating.value.toFixed(1)}
								</Text>
							</View>
							<Text className="text-muted-foreground text-xs font-semibold">
								{compact.format(rating.count).toLowerCase()}{' '}
								{rating.count === 1 ? 'vote' : 'votes'}
							</Text>
						</View>
					) : null}
				</View>
				{note ? (
					<Text
						numberOfLines={1}
						className="text-muted-foreground text-sm font-semibold"
					>
						{note.toLowerCase()}
					</Text>
				) : null}
				<RecipeTags
					brief
					title={recipe.title}
					tags={recipe.tags}
					effort={recipe.effort}
				/>
			</View>
		</Pressable>
	)
}
