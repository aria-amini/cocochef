import {
	foundLimit,
	hostOf,
	optionKey,
	useFinder,
	type FinderFilters,
	type FinderOption,
} from '@cocochef/shared/discover/use-finder'
import { isPastedRecipe } from '@cocochef/shared/recipes/paste'
import { useRouter } from 'expo-router'
import {
	BookmarkSimpleIcon,
	LinkSimpleIcon,
	MagnifyingGlassIcon,
	PlusIcon,
	StarIcon,
	XIcon,
} from 'phosphor-react-native'
import { useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native'

import type { FoundRecipe } from '@/lib/discover/server'
import { importRecipe } from '@/lib/import/server'
import { FilterRow } from '~/components/filters'
import { RecipePicture } from '~/components/recipe-picture'
import { SiteName } from '~/components/site-name'
import { Text, TextInput } from '~/components/ui'
import { useRefresh } from '~/lib/kitchen'
import { useMoreAsScrolled } from '~/lib/more-as-scrolled'
import { useMounted } from '~/lib/mounted'
import { handOver } from '~/lib/pasted'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

type Item =
	| { key: string; label: string }
	| { key: string; option: FinderOption }

// Finding something to cook: any recipe by its name or what's in it, or a
// link to bring one in.
export function Finder({
	onUse,
	onPaste,
	initial = '',
	initialFilters = { picks: {} },
	focus = false,
}: {
	// Given, a recipe picked starts the one being written.
	onUse?: (recipe: { id: string; url?: string | undefined }) => Promise<void>
	// Given, a whole recipe pasted goes to the one being written.
	onPaste?: (text: string) => void
	// What the box already holds.
	initial?: string
	// What already narrows it.
	initialFilters?: FinderFilters
	focus?: boolean
}) {
	const router = useRouter()
	const [value, setValue] = useState(initial)
	const [filters, setFilters] = useState(initialFilters)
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
		leastToBuy: !onUse,
		canWrite: !onUse,
	})

	const { options, sections, busy, run } = finder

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

	const scrolled = useMoreAsScrolled(
		finder.more ? () => setShown((count) => count + foundLimit) : undefined,
		`${shown} ${options.length} ${finder.loading}`,
	)

	const box = (
		<View className="gap-3 pb-2">
			<View className="border-input bg-card min-h-13 flex-row items-center gap-2.5 rounded-xl border px-4">
				{finder.url ? (
					<LinkSimpleIcon size={20} weight="bold" color={color.ink} />
				) : (
					<MagnifyingGlassIcon size={20} weight="bold" color={color.ink} />
				)}
				<TextInput
					accessibilityLabel="find a recipe"
					placeholder="search any recipe"
					placeholderTextColor={color.muted}
					value={value}
					autoFocus={focus}
					// A box of one line would drop the breaks a pasted recipe is known by.
					multiline
					scrollEnabled={false}
					submitBehavior="blurAndSubmit"
					onChangeText={(next) => {
						setShown(foundLimit)
						finder.setError(undefined)

						if (!isPastedRecipe(next)) {
							setValue(next.replaceAll(/\s*\n\s*/g, ' ').slice(0, 2000))

							return
						}

						setValue('')

						if (onPaste) onPaste(next)
						else {
							handOver(next)
							router.push('/new')
						}
					}}
					onSubmitEditing={() => {
						const [first] = options

						// Return brings in a link, or writes what nothing is called.
						if (first && first.kind !== 'recipe') pick(first)
					}}
					autoCapitalize="none"
					autoCorrect={false}
					returnKeyType="search"
					className="text-foreground min-h-12 flex-1 py-3 text-base font-semibold"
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
						onPress={() => pick(item.option)}
					/>
				)
			}
			{...scrolled}
			contentContainerClassName="p-4 pb-10"
			keyboardShouldPersistTaps="handled"
			keyboardDismissMode="on-drag"
		/>
	)
}

function Row({
	option,
	busy,
	off,
	onPress,
}: {
	option: FinderOption
	busy: boolean
	// Something is under way, here or on another row.
	off: boolean
	onPress: () => void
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

	return (
		<FoundRow recipe={option.recipe} busy={busy} off={off} onPress={onPress} />
	)
}

// A found recipe, said quietly: its picture, its name, whose it is, and one line
// of why it is here and how it was rated. A bookmark marks one already kept;
// keeping one is done on its own page.
function FoundRow({
	recipe,
	busy,
	off,
	onPress,
}: {
	recipe: FoundRecipe
	busy: boolean
	off: boolean
	onPress: () => void
}) {
	const { rating } = recipe

	const words = [
		recipe.saved && recipe.draft && 'draft',
		// Why it is here, when its name doesn't say.
		recipe.ingredientMatches.length > 0 &&
			`has ${recipe.ingredientMatches.join(', ')}`,
	]
		.filter(Boolean)
		.join(' · ')

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={[
				recipe.title,
				recipe.siteName,
				rating && `rated ${rating.value.toFixed(1)}`,
				words,
				recipe.saved && 'saved',
			]
				.filter(Boolean)
				.join(', ')}
			disabled={off}
			onPress={onPress}
			className="border-border flex-row items-center gap-3 border-t py-2.5 active:opacity-60"
		>
			<View>
				<RecipePicture
					id={recipe.recipeId}
					title={recipe.title}
					imageUrl={recipe.imageUrl}
					glyph={26}
					className="size-14"
				/>
				{busy ? (
					<View className="bg-background/60 absolute inset-0 items-center justify-center rounded-xl">
						<ActivityIndicator color={color.ink} />
					</View>
				) : null}
			</View>
			<View className="flex-1 gap-0.5">
				<Text numberOfLines={2} className="leading-snug font-bold">
					{recipe.title.toLowerCase()}
				</Text>
				<SiteName url={recipe.url} name={recipe.siteName} />
				{words || rating ? (
					<View className="flex-row items-center gap-1">
						{rating ? (
							<>
								<Text className="text-muted-foreground text-sm font-semibold tabular-nums">
									{rating.value.toFixed(1)}
								</Text>
								<StarIcon size={12} weight="fill" color={color.muted} />
							</>
						) : null}
						{words ? (
							<Text
								numberOfLines={1}
								className="text-muted-foreground shrink text-sm font-semibold"
							>
								{rating ? '· ' : ''}
								{words}
							</Text>
						) : null}
					</View>
				) : null}
			</View>
			{recipe.saved ? (
				<BookmarkSimpleIcon size={16} weight="fill" color={color.eggplant} />
			) : null}
		</Pressable>
	)
}
