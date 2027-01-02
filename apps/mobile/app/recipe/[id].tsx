import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { shortDuration } from '@cocochef/shared/recipes/duration'
import { mealsOf, recipeEffort } from '@cocochef/shared/recipes/effort'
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
import { useNext } from '@cocochef/shared/recipes/use-next'
import { useRecipeRows } from '@cocochef/shared/recipes/use-recipe-rows'
import {
	type RecipeShop,
	useRecipeShop,
} from '@cocochef/shared/recipes/use-recipe-shop'
import { useSaveRecipe } from '@cocochef/shared/recipes/use-save'
import { exportTo } from '@cocochef/shared/recipes/use-transfer'
import { Image } from 'expo-image'
import { useKeepAwake } from 'expo-keep-awake'
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import {
	GlobeHemisphereWestIcon,
	PlusIcon,
	StarIcon,
	XIcon,
} from 'phosphor-react-native'
import { useRef, useState, type ComponentRef, type ReactNode } from 'react'
import {
	Linking,
	Modal,
	Pressable,
	ScrollView,
	Share,
	View,
	useWindowDimensions,
} from 'react-native'
import Animated, {
	LinearTransition,
	ReduceMotion,
} from 'react-native-reanimated'
import {
	SafeAreaProvider,
	SafeAreaView,
	useSafeAreaInsets,
} from 'react-native-safe-area-context'
import { twMerge } from 'tailwind-merge'

import { DoneCooking } from '~/components/done-cooking'
import { Menu, showMenu } from '~/components/menu'
import { NextBar, NextForRecipe } from '~/components/next-for-recipe'
import { useRecipeRefresh } from '~/components/recipe-editor'
import { RecipePicture } from '~/components/recipe-picture'
import { RecipeShareSheet } from '~/components/recipe-share'
import { RecipeTop, recipeTopHeight } from '~/components/recipe-top'
import { SaveChip } from '~/components/save-chip'
import { SiteIcon } from '~/components/site-name'
import { Sprite } from '~/components/sprite'
import {
	Broken,
	Button,
	IconButton,
	Loading,
	Notice,
	Text,
	Tick,
} from '~/components/ui'
import { keepFile } from '~/lib/files'
import { useRecipe, type Recipe } from '~/lib/kitchen'
import { useLetGo } from '~/lib/let-go'
import { fullPhotoUrl, photoUrl, serverUrl } from '~/lib/server'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

const slide = LinearTransition.duration(250).reduceMotion(ReduceMotion.System)

export default function RecipeScreen() {
	const { id } = useLocalSearchParams<{ id: string }>()
	const recipe = useRecipe(id)

	// One still being written stays in the editor until it is finished.
	if (recipe.data?.owned && !recipe.data.finalizedAt)
		return <Redirect href={{ pathname: '/edit/[id]', params: { id } }} />

	if (recipe.data) return <Reader recipe={recipe.data} />

	return (
		<View className="flex-1">
			{recipe.isPending ? (
				<Loading />
			) : recipe.error ? (
				<Broken error={recipe.error} retry={() => void recipe.refetch()} />
			) : (
				<Notice>you can’t open this recipe. it may be private or gone.</Notice>
			)}
			<RecipeTop />
		</View>
	)
}

// Lit for as long as it's cooking: hands are busy and the screen is across the
// counter.
function StayAwake() {
	useKeepAwake()

	return null
}

function Reader({ recipe }: { recipe: Recipe }) {
	const shop = useRecipeShop(recipe.id, recipe.ingredients)

	const { kitchen, ticks, own, cooking, shopping, rows } = useRecipeRows(
		recipe,
		shop,
	)

	const next = useNext(recipe.id, recipe.steps, shop)
	// Said after the last step, while the top of the page can still stop it.
	const [finishing, setFinishing] = useState(false)
	// Once the cook has ticked a food, they're likely making it.
	const [touched, setTouched] = useState(false)
	// Where the page's own button ends, and whether that's scrolled away.
	const nextEnd = useRef(Number.POSITIVE_INFINITY)
	const [past, setPast] = useState(false)
	// The photo is as tall as the screen is wide; the bar over it turns to paper
	// once it's gone.
	const { width } = useWindowDimensions()
	const covered = useSafeAreaInsets().top + recipeTopHeight
	const [pastPhoto, setPastPhoto] = useState(false)
	const over = !!recipe.imageUrl && !pastPhoto
	const page = useRef<ComponentRef<typeof ScrollView>>(null)
	const ingredientsAt = useRef(0)
	// Opened to cook from, it starts at its steps.
	const { at } = useLocalSearchParams<{ at?: string }>()
	const toSteps = useRef(at === 'steps')
	const refresh = useRecipeRefresh()
	const letGo = useLetGo()
	const router = useRouter()
	const save = useSaveRecipe(recipe, refresh)
	const [sharing, setSharing] = useState(false)
	const shareable = recipe.owned && !!recipe.finalizedAt

	// Offered as the page scrolls only to a cook who's making it.
	const barred = past && (next.cooking || next.planned || touched)

	// The one to do next, of those that can be ticked.
	const todo = checkableStepIndexes(recipe.steps).filter(
		(index) => !ticks.checked.has(`s${index}`),
	)

	// Why a food isn't being bought, since each leaves it somewhere else.
	const askWhy = (food: RecipeShop['rows'][number]) =>
		showMenu(
			[
				{
					label: 'already have it',
					onPress: () => void kitchen.mark(food, true),
				},
				{
					label: 'not using it in this recipe',
					onPress: () => void kitchen.leaveOut(food),
				},
			],
			`not buying ${food.name}?`,
		)

	const step = (row: { index: number; label: string; text: string }) => (
		<Step
			key={row.index}
			label={row.label}
			text={row.text}
			cooking={cooking}
			done={ticks.checked.has(`s${row.index}`)}
			current={row.index === todo[0]}
			disabled={finishing}
			onPress={() => ticks.toggle(`s${row.index}`)}
		/>
	)

	const author = recipe.originalAuthorName
		? `copied from ${recipe.originalAuthorName}`
		: recipe.authorName
			? `${recipe.sourceUrl ? 'shared' : 'created'} by ${recipe.authorName}`
			: undefined

	return (
		<View className="flex-1">
			{cooking ? <StayAwake /> : null}
			<ScrollView
				ref={page}
				contentContainerClassName={barred ? 'px-6 pb-40' : 'px-6 pb-16'}
				contentContainerStyle={{
					paddingTop: recipe.imageUrl ? 0 : covered + 24,
				}}
				scrollEventThrottle={32}
				onScroll={({ nativeEvent }) => {
					const { y } = nativeEvent.contentOffset

					setPast(y + covered > nextEnd.current)
					setPastPhoto(y >= width - covered)
				}}
			>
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
					{/* Most are private, so only a public one is marked. */}
					{recipe.owned && recipe.visibility === 'public' ? (
						<View
							accessible
							accessibilityLabel="public recipe"
							className={twMerge(
								'bg-card border-border absolute size-7 items-center justify-center rounded-md border',
								recipe.imageUrl ? 'right-4 bottom-8' : '-top-1 left-21',
							)}
						>
							<GlobeHemisphereWestIcon size={16} color={color.ink} />
						</View>
					) : null}
				</View>
				<Text
					accessibilityRole="header"
					className="text-3xl leading-tight font-bold tracking-tight"
				>
					{recipe.title.toLowerCase()}
				</Text>
				{author ? (
					<Text className="text-muted-foreground mt-1 text-sm">{author}</Text>
				) : null}
				<Facts recipe={recipe} />
				<View
					className="mt-5 min-h-27"
					onLayout={({ nativeEvent: { layout } }) => {
						nextEnd.current = layout.y + layout.height
					}}
				>
					<NextForRecipe next={next} finishing={finishing} />
				</View>

				{sharing ? (
					<RecipeShareSheet
						recipeId={recipe.id}
						onClose={() => setSharing(false)}
					/>
				) : null}

				<View
					className="mt-5"
					onLayout={({ nativeEvent: { layout } }) => {
						ingredientsAt.current = layout.y
					}}
				>
					<Text accessibilityRole="header" className="text-xl font-bold">
						ingredients
					</Text>
					<View className="mt-2">
						{recipe.ingredients.length ? (
							rows.map((row) => {
								if (row.kind === 'heading')
									return (
										<Text
											key={row.key}
											accessibilityRole="header"
											className="border-border border-b pt-4 pb-2 text-sm font-semibold"
										>
											{row.text}
										</Text>
									)

								const { food } = row

								return (
									<Ingredient
										key={row.key}
										row={row}
										label={own ? `have ${row.text}` : `use ${row.text}`}
										indented={own || row.leftOut}
										slides={shopping || cooking}
										disabled={finishing || (own && !food)}
										onPress={() => {
											if (!own) row.use()
											else if (food) {
												setTouched(true)
												void kitchen.mark(food, !row.ticked)
											}
										}}
									>
										{food && row.leftOut ? (
											<Button
												quiet
												small
												icon={PlusIcon}
												className="mt-1 border-transparent"
												label={`use ${food.name} after all`}
												disabled={finishing}
												onPress={() => void kitchen.useAfterAll(food, shopping)}
											>
												use it
											</Button>
										) : food && row.canLeave ? (
											<IconButton
												icon={XIcon}
												size={16}
												tint={color.muted}
												label={`not ${cooking ? 'using' : 'buying'} ${food.name}`}
												disabled={finishing}
												onPress={() => {
													if (cooking) void kitchen.leaveOut(food)
													else askWhy(food)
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

				<View
					className="mt-10"
					onLayout={({ nativeEvent: { layout } }) => {
						if (!toSteps.current) return
						toSteps.current = false
						page.current?.scrollTo({
							y: layout.y - covered,
							animated: false,
						})
					}}
				>
					<View className="min-h-11 flex-row items-center justify-between">
						<Text accessibilityRole="header" className="text-xl font-bold">
							steps
						</Text>
						{cooking ? (
							<Pressable
								accessibilityRole="button"
								onPress={() =>
									page.current?.scrollTo({
										y: ingredientsAt.current - covered,
									})
								}
								className="min-h-11 justify-center active:opacity-60"
							>
								<Text className="font-semibold underline">ingredients</Text>
							</Pressable>
						) : null}
					</View>
					{recipe.steps.length ? (
						stepRows(recipe.steps).map((row) =>
							row.kind === 'group' ? (
								<View key={row.index} className="border-border border-b pb-2">
									<View className="flex-row gap-3 pt-3 pb-1">
										{/* Its steps have ticks, not numbers, so it has none either. */}
										{cooking ? null : (
											<Text className="text-muted-foreground w-6 text-sm leading-relaxed font-semibold tabular-nums">
												{row.label}
											</Text>
										)}
										<StepText text={row.text} className="font-bold" />
									</View>
									<View className="border-border ml-3 border-l pl-3">
										{row.children.map(step)}
									</View>
								</View>
							) : (
								<View key={row.index} className="border-border border-b">
									{step(row)}
								</View>
							),
						)
					) : (
						<Text className="py-4 text-sm font-semibold">no steps yet</Text>
					)}
					{cooking ? (
						<DoneCooking
							recipeId={recipe.id}
							shop={shop}
							left={todo.length}
							finishing={finishing}
							onFinishing={setFinishing}
						/>
					) : null}
				</View>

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
			<RecipeTop over={over}>
				{recipe.owned ? null : (
					<SaveChip
						title={recipe.title}
						bare
						saved={save.saved}
						busy={save.updating || letGo.isPending}
						onPress={() => {
							if (!save.saved) save.toggle()
							else
								letGo.mutate({ recipe, shared: true, onConfirm: save.toggle })
						}}
					/>
				)}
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
							? [
									{ label: 'share', onPress: () => setSharing(true) },
									{
										label: 'save as a file',
										onPress: () =>
											void exportTo(keepFile, recipe).catch(() =>
												toast("couldn't export that — try again"),
											),
									},
								]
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
			</RecipeTop>
			{barred ? <NextBar next={next} finishing={finishing} /> : null}
		</View>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<View className="mt-10">
			<Text accessibilityRole="header" className="mb-2 text-xl font-bold">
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
				className="bg-secondary -mx-6 mb-4 aspect-square"
			>
				<Image
					source={photoUrl(image, 800)}
					style={{ flex: 1 }}
					contentFit="cover"
					transition={150}
				/>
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

	const rated =
		typeof recipe.ratingValue === 'number' && recipe.ratingCount
			? { value: recipe.ratingValue, count: recipe.ratingCount }
			: undefined

	// Under the rating, a line each; unrated, a line of its own.
	const from = links.length
		? links.map((link, index) =>
				link ? (
					<View
						// The same page can be linked twice; its place tells them apart.
						key={index}
						className="flex-row items-center gap-1.5"
					>
						<SiteIcon url={link} />
						<Text
							accessibilityRole="link"
							numberOfLines={1}
							onPress={() => void Linking.openURL(link)}
							className={twMerge(note, 'shrink underline')}
						>
							{isYouTube(link) ? 'watch on youtube' : hostOf(link)}
						</Text>
					</View>
				) : null,
			)
		: null

	return (
		<View className="mt-4 gap-3">
			<View className="flex-row flex-wrap gap-x-4 gap-y-3">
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
				{rated ? (
					<View className="min-w-24 flex-1 gap-1">
						<View
							accessible
							accessibilityLabel={`rated ${rated.value.toFixed(1)} by ${rated.count}`}
							className="flex-row items-center gap-1"
						>
							<StarIcon size={12} weight="fill" color={color.yolk} />
							<Text className="font-bold tabular-nums">
								{rated.value.toFixed(1)}
							</Text>
							<Text className="text-muted-foreground font-bold tabular-nums">
								{`(${compact.format(rated.count).toLowerCase()})`}
							</Text>
						</View>
						{from}
					</View>
				) : null}
			</View>
			{effort.dayBefore ? (
				<Text className={note}>start the day before</Text>
			) : null}
			{rated ? null : from ? (
				<View className="flex-row flex-wrap gap-x-4 gap-y-1">{from}</View>
			) : null}
		</View>
	)
}

// Ticked when it's home, and, while it's cooking, once it's gone in. All of the row
// ticks it, for a floury finger.
function Ingredient({
	row,
	label,
	indented,
	slides,
	disabled,
	onPress,
	children,
}: {
	row: { text: string; plain: boolean; ticked: boolean; faded: boolean }
	label: string
	// In line with the rows that have a tick, when it has none.
	indented: boolean
	// Ticked, a food is seen to go where it went.
	slides: boolean
	disabled: boolean
	onPress: () => void
	children?: ReactNode
}) {
	const { main, detail } = splitIngredientDetails(abbreviateUnits(row.text))
	const line = 'min-h-11 flex-1 flex-row items-start gap-3 py-2.5'

	const words = (
		<View
			className={twMerge(
				'flex-1 flex-row items-start gap-3',
				row.faded && 'opacity-45',
			)}
		>
			<View className="-my-0.5">
				<Sprite look={ingredientItemLook(row.text)} size={36} />
			</View>
			<View className="flex-1">
				<Text>{main}</Text>
				{detail ? (
					<Text className="text-muted-foreground text-sm">{detail}</Text>
				) : null}
			</View>
		</View>
	)

	return (
		<Animated.View {...(slides ? { layout: slide } : {})}>
			<View className="border-border flex-row items-start border-b">
				{row.plain ? (
					<View className={line}>
						{indented ? <View className="size-6" /> : null}
						{words}
					</View>
				) : (
					<Pressable
						accessibilityRole="checkbox"
						accessibilityLabel={label}
						accessibilityState={{ checked: row.ticked, disabled }}
						disabled={disabled}
						onPress={onPress}
						className={twMerge(line, 'active:opacity-60')}
					>
						<Tick on={row.ticked} />
						{words}
					</Pressable>
				)}
				{children}
			</View>
		</Animated.View>
	)
}

// A step as its cook broke it up: each line set a little apart, so a long one
// reads a piece at a time.
const StepText = ({
	text,
	className,
}: {
	text: string
	className?: string
}) => (
	<View className="flex-1 gap-2">
		{text.split('\n').map((line, at) => (
			<Text key={at} className={twMerge('leading-relaxed', className)}>
				{line}
			</Text>
		))}
	</View>
)

function Step({
	label,
	text,
	cooking,
	done,
	current,
	disabled,
	onPress,
}: {
	label: string
	text: string
	cooking: boolean
	done: boolean
	// The one to do next.
	current: boolean
	disabled: boolean
	onPress: () => void
}) {
	const row = 'min-h-11 flex-row items-start gap-3 py-3'

	// A number until it's cooking, and then a tick.
	if (!cooking)
		return (
			<View className={row}>
				<Text className="text-muted-foreground w-6 text-sm leading-relaxed font-semibold tabular-nums">
					{label}
				</Text>
				<StepText text={text} />
			</View>
		)

	return (
		<Pressable
			accessibilityRole="checkbox"
			accessibilityLabel={`step ${label}: ${text}`}
			accessibilityState={{ checked: done, disabled }}
			disabled={disabled}
			onPress={onPress}
			className={twMerge(row, done && 'opacity-45')}
		>
			<Tick on={done} />
			<StepText text={text} className={current ? 'font-semibold' : ''} />
		</Pressable>
	)
}
