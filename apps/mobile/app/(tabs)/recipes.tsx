import { mealLog } from '@cocochef/shared/cooking/meal-log'
import { useCooked } from '@cocochef/shared/cooking/use-plans'
import {
	noneYet,
	progressOf,
	type ShelfKind,
	shelfKinds,
	shelfSections,
	type ShelfRecipe,
} from '@cocochef/shared/recipes/shelf'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { shareable } from '@cocochef/shared/sharing/use-publishing'
import { undoToast } from '@cocochef/shared/utils/undo-toast'
import { Link, Tabs, useRouter } from 'expo-router'
import { ArrowRightIcon, ExportIcon, PlusIcon } from 'phosphor-react-native'
import { startTransition, useOptimistic, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { removeSavedRecipe, saveRecipe } from '@/lib/recipes/server'
import { AccountButton } from '~/components/account-button'
import { ChoiceChips } from '~/components/choice-chips'
import { PageSection } from '~/components/page-section'
import { useRecipeRefresh } from '~/components/recipe-editor'
import { RecipeGlyph, RecipePicture } from '~/components/recipe-picture'
import { SaveChip } from '~/components/save-chip'
import { SearchBox } from '~/components/search-box'
import { ShareRecipes } from '~/components/share-recipes'
import { Broken, Button, Loading, Text } from '~/components/ui'
import { usePull, useShelf, type Shelf as Loaded } from '~/lib/kitchen'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

export default function Recipes() {
	const shelf = useShelf()

	return (
		<View className="flex-1">
			<Tabs.Screen options={{ headerRight: () => <AccountButton /> }} />
			<SearchBox />
			{shelf.isPending ? (
				<Loading />
			) : shelf.data ? (
				<Shelf loaded={shelf.data} />
			) : (
				<Broken error={shelf.error} retry={() => void shelf.refetch()} />
			)}
		</View>
	)
}

// Your recipes, drafts first, then those you saved and wrote together, the latest
// leading; and the ones you cooked lately.
function Shelf({ loaded }: { loaded: Loaded }) {
	const router = useRouter()
	const refresh = useRecipeRefresh()
	const [kind, setKind] = useState<ShelfKind>('all')
	const [sharing, setSharing] = useState(false)
	const meals = useCooked(true)
	const cooked = meals.data

	// Taken off, a recipe leaves the shelf at the tap; the server's own shelf
	// takes over once it arrives, and brings it back if that failed.
	const [recipes, takeOff] = useOptimistic(loaded.recipes, (now, id: string) =>
		now.filter((recipe) => recipe.id !== id),
	)

	const { mine, drafts } = shelfSections(recipes, [], loaded.viewerId)
	const written = new Set(drafts)
	const finished = recipes.filter((recipe) => !written.has(recipe))
	const toShare = shareable(recipes, loaded.viewerId)

	// With none to show, adding one is what the page is for, until there's one. A
	// cook with recipes isn't asked to add one to cook it.
	const first = !recipes.length && (kind === 'all' || cooked?.length === 0)

	const unsave = (recipe: ShelfRecipe) =>
		startTransition(async () => {
			takeOff(recipe.id)

			try {
				const removed = await removeSavedRecipe({ data: { id: recipe.id } })

				undoToast('taken off your recipes', () => {
					saveRecipe({
						data: { id: recipe.id, notes: removed?.notes ?? undefined },
					})
						.then(refresh)
						.catch(() => toast("couldn't put it back — try again"))
				})
			} catch {
				toast("couldn't take it off — try again")
			}

			await refresh()
		})

	return (
		<ScrollView
			contentContainerClassName="px-6 pt-6 pb-10"
			refreshControl={usePull(refresh)}
		>
			<PageSection
				title="your recipes"
				end={
					first ? null : (
						<View className="flex-row gap-2">
							{/* Only the ones made by the cook: a saved one is public already. */}
							{toShare.length && kind === 'all' ? (
								<Button
									soft
									small
									icon={ExportIcon}
									label="share recipes"
									onPress={() => setSharing(true)}
								>
									share
								</Button>
							) : null}
							<Button
								soft
								small
								icon={PlusIcon}
								label="add a recipe"
								onPress={() => router.push('/new')}
							>
								add
							</Button>
						</View>
					)
				}
			>
				<ChoiceChips
					label="show"
					choices={shelfKinds.map((name) => ({ name }))}
					picked={kind}
					onPick={setKind}
				/>
				{first ? (
					<FirstRecipe>{noneYet[kind]}</FirstRecipe>
				) : kind === 'all' ? (
					<>
						{drafts.map((recipe) => (
							<Draft key={recipe.id} recipe={recipe} />
						))}
						<View className="flex-row flex-wrap justify-between gap-y-4">
							{finished.map((recipe) => (
								<Tile
									key={recipe.id}
									recipe={recipe}
									{...(mine(recipe) ? {} : { onUnsave: () => unsave(recipe) })}
								/>
							))}
						</View>
					</>
				) : cooked?.length ? (
					<MealLog meals={cooked} />
				) : cooked ? (
					<Text className="text-muted-foreground py-2">{noneYet.cooked}</Text>
				) : meals.isError ? (
					<View className="items-start gap-3">
						<Text className="text-muted-foreground py-2">
							couldn&apos;t load what you cooked
						</Text>
						<Button quiet onPress={() => void meals.refetch()}>
							try again
						</Button>
					</View>
				) : (
					<Loading />
				)}
			</PageSection>
			{sharing ? (
				<ShareRecipes recipes={toShare} onClose={() => setSharing(false)} />
			) : null}
		</ScrollView>
	)
}

// Where the first recipe will go: dashed until there is one.
const FirstRecipe = ({ children }: { children: string }) => (
	<Link href="/new" asChild>
		<Pressable
			accessibilityRole="link"
			accessibilityLabel="add a recipe"
			className="border-foreground/30 min-h-48 items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 active:opacity-60"
		>
			<PlusIcon size={32} weight="bold" color={color.ink} />
			<View className="gap-1">
				<Text className="text-center text-xl font-bold">add a recipe</Text>
				<Text className="text-muted-foreground text-center">{children}</Text>
			</View>
		</Pressable>
	</Link>
)

// A recipe as a tile: its photo over a paper title bar, or, without one, its own
// tint with a glyph in the corner and the name set large.
function Tile({
	recipe,
	onUnsave,
}: {
	recipe: ShelfRecipe
	// Saved from someone else, it can be taken off from its corner.
	onUnsave?: () => void
}) {
	const { id, title, imageUrl } = recipe

	const byYou = onUnsave ? null : (
		<Text className="text-foreground/70 text-xs font-semibold">by you</Text>
	)

	return (
		<View className="w-[48.5%]">
			<Link href={{ pathname: '/recipe/[id]', params: { id } }} asChild>
				<Pressable
					accessibilityRole="link"
					accessibilityLabel={onUnsave ? title : `${title}, by you`}
					className={twMerge(
						'border-border aspect-square overflow-hidden rounded-xl border active:opacity-70',
						imageUrl ? 'bg-card' : tileColors[tileColorFor(id)],
					)}
				>
					{imageUrl ? (
						<>
							<RecipePicture
								id={id}
								title={title}
								imageUrl={imageUrl}
								className="w-full flex-1 rounded-none border-0"
							/>
							<View className="border-border gap-0.5 border-t px-2.5 py-1.5">
								<Text
									numberOfLines={2}
									className="text-sm leading-tight font-bold"
								>
									{title.toLowerCase()}
								</Text>
								{byYou}
							</View>
						</>
					) : (
						<>
							<View className="items-end p-3 opacity-60">
								<RecipeGlyph title={title} size={40} />
							</View>
							<View className="absolute inset-x-3 bottom-2.5 gap-1">
								<Text
									numberOfLines={3}
									className="text-xl leading-tight font-bold"
								>
									{title.toLowerCase()}
								</Text>
								{byYou}
							</View>
						</>
					)}
				</Pressable>
			</Link>
			{onUnsave ? <SaveChip title={title} saved onPress={onUnsave} /> : null}
		</View>
	)
}

// One still being written: how far it has got, and a tap from carrying on.
const Draft = ({ recipe }: { recipe: ShelfRecipe }) => (
	<Link href={{ pathname: '/edit/[id]', params: { id: recipe.id } }} asChild>
		<Pressable
			accessibilityRole="link"
			className="border-input min-h-16 flex-row items-center gap-3 rounded-xl border border-dashed px-4 py-3 active:opacity-60"
		>
			<View className="flex-1">
				<Text numberOfLines={1} className="font-bold">
					{recipe.title}
				</Text>
				<Text className="text-muted-foreground text-sm font-semibold">
					draft · {progressOf(recipe.written)}
				</Text>
			</View>
			<ArrowRightIcon size={16} weight="bold" color={color.muted} />
		</Pressable>
	</Link>
)

// What you cooked and when, a line each, newest first. A day is said once,
// however much was cooked on it.
const MealLog = ({
	meals,
}: {
	meals: NonNullable<ReturnType<typeof useCooked>['data']>
}) => (
	<View accessibilityLabel="cooked">
		{mealLog(meals).map(
			({ id, recipeId, title, imageUrl, day, sameDay }, at) => (
				<Link
					key={id}
					href={{ pathname: '/recipe/[id]', params: { id: recipeId } }}
					asChild
				>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel={`${title}, ${day.date}`}
						className={twMerge(
							'border-border min-h-12 flex-row items-center gap-3 py-1 active:opacity-60',
							at > 0 && 'border-t',
						)}
					>
						<Text className="text-muted-foreground w-24 text-sm tabular-nums">
							{sameDay ? null : (
								<>
									<Text className="text-sm font-semibold">
										{day.date.toLowerCase()}
									</Text>
									{day.weekday ? ` ${day.weekday.toLowerCase()}` : null}
								</>
							)}
						</Text>
						<RecipePicture
							id={recipeId}
							title={title}
							imageUrl={imageUrl}
							glyph={18}
							className="size-8 rounded-md"
						/>
						<Text numberOfLines={1} className="flex-1 font-semibold">
							{title.toLowerCase()}
						</Text>
					</Pressable>
				</Link>
			),
		)}
	</View>
)
