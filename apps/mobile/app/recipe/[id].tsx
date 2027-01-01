import { useMake } from '@cocochef/shared/cooking/use-make'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { shortDuration } from '@cocochef/shared/recipes/duration'
import { mealsOf, recipeEffort } from '@cocochef/shared/recipes/effort'
import { ingredientViewRows } from '@cocochef/shared/recipes/ingredient-groups'
import {
	abbreviateUnits,
	ingredientHeading,
	splitIngredientDetails,
} from '@cocochef/shared/recipes/ingredient-line'
import { hostOf, isYouTube } from '@cocochef/shared/recipes/source'
import {
	checkableStepIndexes,
	stepRows,
} from '@cocochef/shared/recipes/step-groups'
import { useFoodMarks } from '@cocochef/shared/recipes/use-readiness'
import { useRecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { useSaveRecipe } from '@cocochef/shared/recipes/use-save'
import { Image } from 'expo-image'
import { useKeepAwake } from 'expo-keep-awake'
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { ArrowsOutSimpleIcon, StarIcon, XIcon } from 'phosphor-react-native'
import { useRef, useState, type ReactNode } from 'react'
import {
	Alert,
	Linking,
	Modal,
	Pressable,
	ScrollView,
	Share,
	View,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { twMerge } from 'tailwind-merge'

import { DoneCooking } from '~/components/done-cooking'
import { FoodStatus } from '~/components/food-status'
import { Menu } from '~/components/menu'
import { NextForRecipe } from '~/components/readiness'
import { useRecipeRefresh } from '~/components/recipe-editor'
import { RecipePicture } from '~/components/recipe-picture'
import { RecipeShareSheet } from '~/components/recipe-share'
import { SaveChip } from '~/components/save-chip'
import { Sprite } from '~/components/sprite'
import {
	Broken,
	IconButton,
	Loading,
	Notice,
	Text,
	Tick,
} from '~/components/ui'
import { useRecipe, type Recipe } from '~/lib/kitchen'
import { useLetGo } from '~/lib/let-go'
import { fullPhotoUrl, photoUrl, serverUrl } from '~/lib/server'
import { color } from '~/lib/theme'

export default function RecipeScreen() {
	const { id } = useLocalSearchParams<{ id: string }>()
	const recipe = useRecipe(id)

	// Hands are busy and the screen is across the counter.
	useKeepAwake()

	if (recipe.isPending) return <Loading />

	// One still being written stays in the editor until it is finished.
	if (recipe.data?.owned && !recipe.data.finalizedAt)
		return <Redirect href={{ pathname: '/edit/[id]', params: { id } }} />

	if (recipe.data) return <Reader recipe={recipe.data} />

	if (recipe.error)
		return <Broken error={recipe.error} retry={() => void recipe.refetch()} />

	return <Notice>you can’t open this recipe. it may be private or gone.</Notice>
}

function Reader({ recipe }: { recipe: Recipe }) {
	const shop = useRecipeShop(recipe.id, recipe.ingredients)
	const { checked, toggle, cooking } = useTicks(recipe.id, shop.signedIn)
	const foods = useFoodMarks(recipe.id, shop)
	const { making, known, make } = useMake(recipe.id, shop)
	// Asked once a visit, as on the website.
	const offered = useRef(false)
	const router = useRouter()
	const refresh = useRecipeRefresh()
	const letGo = useLetGo()
	const save = useSaveRecipe(recipe, refresh)
	const [sharing, setSharing] = useState(false)
	const shareable = recipe.owned && !!recipe.finalizedAt

	const offer = () => {
		if (!known || making || offered.current) return
		offered.current = true

		Alert.alert(
			'making this?',
			"it goes on home with your dinners, and you can add what's missing to your groceries.",
			[
				{ text: 'not now', style: 'cancel' },
				{ text: 'make this', onPress: () => void make() },
			],
		)
	}

	// Every step ticked off: the cook is most likely done.
	const steps = checkableStepIndexes(recipe.steps)

	const stepsDone =
		steps.length > 0 && steps.every((index) => checked.has(`s${index}`))

	const author = recipe.originalAuthorName
		? `copied from ${recipe.originalAuthorName}`
		: recipe.authorName
			? `${recipe.sourceUrl ? 'shared' : 'created'} by ${recipe.authorName}`
			: undefined

	return (
		<ScrollView contentContainerClassName="p-4 pb-16">
			<Stack.Screen
				options={{
					title: '',
					headerRight: () => (
						<Menu
							label="recipe options"
							items={[
								{
									label: recipe.owned ? 'edit' : 'edit a copy',
									onPress: () =>
										router.push({
											pathname: '/edit/[id]',
											params: { id: recipe.id },
										}),
								},
								...(shareable
									? [{ label: 'share', onPress: () => setSharing(true) }]
									: recipe.publicPath
										? [
												{
													label: 'send its link',
													onPress: () =>
														void Share.share({
															url: `${serverUrl}${recipe.publicPath}`,
														}),
												},
											]
										: []),
							]}
						/>
					),
				}}
			/>
			<View>
				{recipe.imageUrl ? (
					<Photo image={recipe.imageUrl} title={recipe.title} />
				) : (
					<RecipePicture
						id={recipe.id}
						title={recipe.title}
						imageUrl={null}
						className="mb-3 size-24"
					/>
				)}
			</View>
			<View className="flex-row items-start gap-3">
				<Text
					accessibilityRole="header"
					className="flex-1 text-2xl font-bold tracking-tight"
				>
					{recipe.title}
				</Text>
				{recipe.owned ? null : (
					<SaveChip
						title={recipe.title}
						beside
						saved={save.saved}
						busy={save.updating || letGo.isPending}
						onPress={() => {
							if (!save.saved) save.toggle()
							else
								letGo.mutate({ recipe, shared: true, onConfirm: save.toggle })
						}}
					/>
				)}
			</View>
			{author ? (
				<Text className="text-muted-foreground mt-1 text-sm">{author}</Text>
			) : null}
			<Facts recipe={recipe} />
			<View className="mt-5">
				<NextForRecipe recipeId={recipe.id} shop={shop} />
			</View>

			{sharing ? (
				<RecipeShareSheet
					recipeId={recipe.id}
					onClose={() => setSharing(false)}
				/>
			) : null}

			<View className="mt-8">
				<Text accessibilityRole="header" className="text-lg font-semibold">
					ingredients
				</Text>
				<View className="mt-2">
					{recipe.ingredients.length ? (
						ingredientViewRows(
							recipe.ingredients,
							false,
							recipe.ingredientCategories,
						).map((row) => {
							const food =
								row.kind === 'ingredient' ? foods.find(row.text) : undefined

							return row.kind === 'heading' ? (
								<Text
									key={row.key}
									accessibilityRole="header"
									className="border-border border-b pt-4 pb-2 text-sm font-semibold"
								>
									{row.text}
								</Text>
							) : (
								<Ingredient
									key={row.key}
									text={row.text}
									cooking={cooking}
									done={checked.has(`i${row.index}`)}
									onPress={() => toggle(`i${row.index}`)}
								>
									{food ? (
										<FoodStatus
											name={food.name}
											standing={foods.standing(food)}
											onMark={(have) => {
												void foods.mark(food, have)
												offer()
											}}
										/>
									) : null}
								</Ingredient>
							)
						})
					) : (
						<Text className="py-4 text-sm font-semibold">
							no ingredients yet
						</Text>
					)}
				</View>
			</View>

			<Section title="steps">
				{recipe.steps.length ? (
					stepRows(recipe.steps).map((row) =>
						row.kind === 'group' ? (
							<View key={row.index} className="border-border border-b pb-2">
								<Text className="pt-3 pb-1 font-bold">{row.text}</Text>
								<View className="border-border ml-3 border-l pl-3">
									{row.children.map((child) => (
										<Step
											key={child.index}
											nested
											label={child.label}
											text={child.text}
											cooking={cooking}
											done={checked.has(`s${child.index}`)}
											onPress={() => toggle(`s${child.index}`)}
										/>
									))}
								</View>
							</View>
						) : (
							<Step
								key={row.index}
								label={row.label}
								text={row.text}
								cooking={cooking}
								done={checked.has(`s${row.index}`)}
								onPress={() => toggle(`s${row.index}`)}
							/>
						),
					)
				) : (
					<Text className="py-4 text-sm font-semibold">no steps yet</Text>
				)}
				{cooking ? (
					<DoneCooking recipeId={recipe.id} shop={shop} stepsDone={stepsDone} />
				) : null}
			</Section>

			{recipe.sourceNotes ? (
				<Section title="recipe notes">
					<Text className="leading-relaxed">{recipe.sourceNotes}</Text>
				</Section>
			) : null}
			{recipe.notes ? (
				<Section title="notes">
					<Text className="leading-relaxed">{recipe.notes}</Text>
				</Section>
			) : null}
		</ScrollView>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<View className="mt-10">
			<Text accessibilityRole="header" className="mb-2 text-lg font-semibold">
				{title}
			</Text>
			{children}
		</View>
	)
}

// The recipe's photo, opened to the whole screen, uncropped, by a tap.
function Photo({ image, title }: { image: string; title: string }) {
	const [open, setOpen] = useState(false)
	const close = () => setOpen(false)

	return (
		<>
			<Pressable
				accessibilityRole="imagebutton"
				accessibilityLabel={`see the photo of ${title} full screen`}
				onPress={() => setOpen(true)}
				className="border-border bg-secondary mb-4 aspect-[4/3] w-full overflow-hidden rounded-xl border"
			>
				<Image
					source={photoUrl(image, 800)}
					style={{ flex: 1 }}
					contentFit="cover"
					transition={150}
				/>
				<View className="bg-card/90 border-border absolute right-2 bottom-2 size-8 items-center justify-center rounded-full border">
					<ArrowsOutSimpleIcon size={16} weight="bold" color={color.ink} />
				</View>
			</Pressable>
			<Modal
				visible={open}
				animationType="fade"
				presentationStyle="overFullScreen"
				onRequestClose={close}
			>
				<SafeAreaProvider>
					<SafeAreaView className="bg-foreground flex-1">
						{/* Pinched to look closer; iOS's own scroll view does it. */}
						<ScrollView
							maximumZoomScale={4}
							centerContent
							contentContainerClassName="flex-1"
						>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="close the photo"
								onPress={close}
								className="flex-1"
							>
								<Image
									source={fullPhotoUrl(image)}
									style={{ flex: 1 }}
									contentFit="contain"
								/>
							</Pressable>
						</ScrollView>
						<View className="bg-card absolute top-16 right-4 rounded-full">
							<IconButton icon={XIcon} label="close" onPress={close} />
						</View>
					</SafeAreaView>
				</SafeAreaProvider>
			</Modal>
		</>
	)
}

const compact = new Intl.NumberFormat('en', { notation: 'compact' })

// What it asks of the cook, and what others made of it, as up to three
// numbers with the detail under each.
function Facts({ recipe }: { recipe: Recipe }) {
	const effort = recipeEffort({
		...recipe,
		foods: recipe.ingredients.filter(
			(line) => line.trim() && ingredientHeading(line) === undefined,
		),
	})

	const meals = mealsOf(effort)
	const hands = effort.activeMinutes ?? effort.totalMinutes
	const waiting = effort.waitingMinutes ?? 0
	const links = [recipe.sourceUrl, ...(recipe.links ?? [])].filter(Boolean)

	const note = 'text-muted-foreground text-sm font-semibold'

	return (
		<View className="mt-4 gap-3">
			<View className="flex-row flex-wrap gap-x-6 gap-y-3">
				{hands === undefined ? null : (
					<View>
						<Text className="font-bold tabular-nums">
							{shortDuration(effort.totalMinutes ?? hands + waiting)}
						</Text>
						<Text className={note}>
							{waiting > 0
								? `${shortDuration(hands)} hands on`
								: 'all hands on'}
						</Text>
					</View>
				)}
				{meals ? (
					<View>
						<Text className="font-bold tabular-nums">
							{`${meals} ${meals === 1 ? 'meal' : 'meals'}`}
						</Text>
						<Text className={note}>keeps {effort.keeps.days}</Text>
						{effort.keeps.freezes ? (
							<Text className={note}>freezes well</Text>
						) : null}
					</View>
				) : null}
				{typeof recipe.ratingValue === 'number' && recipe.ratingCount ? (
					<View
						accessible
						accessibilityLabel={`rated ${recipe.ratingValue.toFixed(1)} by ${recipe.ratingCount}`}
					>
						<View className="flex-row items-center gap-1">
							<StarIcon size={13} weight="fill" color={color.yolk} />
							<Text className="font-bold tabular-nums">
								{recipe.ratingValue.toFixed(1)}
							</Text>
						</View>
						<Text className={note}>
							{`${compact.format(recipe.ratingCount).toLowerCase()} ratings`}
						</Text>
					</View>
				) : null}
			</View>
			{effort.dayBefore ? (
				<Text className={note}>start the day before</Text>
			) : null}
			{links.length ? (
				<View className="flex-row flex-wrap gap-x-4 gap-y-1">
					{links.map((link, index) =>
						link ? (
							<Text
								// The same page can be linked twice; its place tells them apart.
								key={index}
								accessibilityRole="link"
								onPress={() => void Linking.openURL(link)}
								className={twMerge(note, 'underline')}
							>
								{isYouTube(link) ? 'watch on youtube' : hostOf(link)}
							</Text>
						) : null,
					)}
				</View>
			) : null}
		</View>
	)
}

// Ticked once it's prepped, while it's cooking. Before then, its children say
// whether it's here.
function Ingredient({
	text,
	cooking,
	done: ticked,
	onPress,
	children,
}: {
	text: string
	cooking: boolean
	done: boolean
	onPress: () => void
	children?: ReactNode
}) {
	const { main, detail } = splitIngredientDetails(abbreviateUnits(text))
	const done = cooking && ticked
	const row = 'border-border min-h-11 flex-row items-start gap-3 border-b py-3'

	const words = (
		<>
			<Sprite look={ingredientItemLook(text)} size={24} />
			<View className="flex-1">
				<Text className={twMerge(done && 'text-muted-foreground line-through')}>
					{main}
				</Text>
				{detail ? (
					<Text className="text-muted-foreground text-sm">{detail}</Text>
				) : null}
			</View>
		</>
	)

	if (!cooking)
		return (
			<View className={row}>
				{words}
				{children}
			</View>
		)

	return (
		<Pressable
			accessibilityRole="checkbox"
			accessibilityLabel={`prepped ${text}`}
			accessibilityState={{ checked: done }}
			onPress={onPress}
			className={row}
		>
			<Tick on={done} />
			{words}
		</Pressable>
	)
}

function Step({
	label,
	text,
	cooking,
	done,
	nested = false,
	onPress,
}: {
	label: string
	text: string
	cooking: boolean
	done: boolean
	nested?: boolean
	onPress: () => void
}) {
	const row = twMerge(
		'min-h-11 flex-row items-start gap-3',
		nested ? 'py-2' : 'border-border border-b py-3',
	)

	// A number until it's cooking, and then a tick.
	if (!cooking)
		return (
			<View className={row}>
				<Text className="text-muted-foreground w-6 text-sm leading-relaxed font-semibold tabular-nums">
					{label}
				</Text>
				<Text className="flex-1 leading-relaxed">{text}</Text>
			</View>
		)

	return (
		<Pressable
			accessibilityRole="checkbox"
			accessibilityLabel={`step ${label}: ${text}`}
			accessibilityState={{ checked: done }}
			onPress={onPress}
			className={row}
		>
			<Tick on={done} />
			<Text
				className={twMerge(
					'flex-1 leading-relaxed',
					done && 'text-muted-foreground line-through',
				)}
			>
				{text}
			</Text>
		</Pressable>
	)
}
