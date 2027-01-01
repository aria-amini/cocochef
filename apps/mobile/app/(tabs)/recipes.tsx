import type { Readiness } from '@cocochef/shared/pantry/readiness'
import { formatMinutes } from '@cocochef/shared/recipes/model'
import {
	progressOf,
	shelfSections,
	type ShelfRecipe,
} from '@cocochef/shared/recipes/shelf'
import { undoToast } from '@cocochef/shared/utils/undo-toast'
import { Link, Tabs, useRouter } from 'expo-router'
import {
	ArrowRightIcon,
	BookmarkSimpleIcon,
	CookingPotIcon,
	GlobeHemisphereWestIcon,
	LinkSimpleIcon,
	PencilSimpleLineIcon,
	PlusIcon,
	UserIcon,
	type Icon,
} from 'phosphor-react-native'
import { startTransition, useOptimistic, type ReactNode } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { removeSavedRecipe, saveRecipe } from '@/lib/recipes/server'
import { AccountButton } from '~/components/account-button'
import { ReadyBar } from '~/components/readiness'
import { useRecipeRefresh } from '~/components/recipe-editor'
import { RecipePicture } from '~/components/recipe-picture'
import { SaveChip } from '~/components/save-chip'
import { Broken, IconButton, Loading, Text } from '~/components/ui'
import {
	usePull,
	useShelf,
	useShelfReadiness,
	type Shelf as Loaded,
} from '~/lib/kitchen'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

export default function Recipes() {
	const shelf = useShelf()
	const router = useRouter()

	return (
		<>
			<Tabs.Screen
				options={{
					headerRight: () => (
						<View className="flex-row items-center">
							<IconButton
								icon={PlusIcon}
								label="add a recipe"
								tint={color.frameInk}
								onPress={() => router.push('/new')}
							/>
							<AccountButton />
						</View>
					),
				}}
			/>
			{shelf.isPending ? (
				<Loading />
			) : shelf.data ? (
				<Shelf loaded={shelf.data} />
			) : (
				<Broken error={shelf.error} retry={() => void shelf.refetch()} />
			)}
		</>
	)
}

// Your recipes: the ones you're making, the ones still being written, the
// ones you wrote, and the ones you saved. Finding new ones is home's job.
function Shelf({ loaded }: { loaded: Loaded }) {
	const refresh = useRecipeRefresh()
	const readiness = useShelfReadiness().data

	// Taken off, a recipe leaves the shelf at the tap; the server's own shelf
	// takes over once it arrives, and brings it back if that failed.
	const [recipes, takeOff] = useOptimistic(loaded.recipes, (now, id: string) =>
		now.filter((recipe) => recipe.id !== id),
	)

	const { mine, drafts, inProgress, own, saved } = shelfSections(
		recipes,
		loaded.inProgress,
		loaded.viewerId,
	)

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

	const tile = (recipe: ShelfRecipe) => (
		<Tile
			key={recipe.id}
			recipe={recipe}
			ready={readiness?.[recipe.id]}
			{...(mine(recipe) ? {} : { onUnsave: () => unsave(recipe) })}
		/>
	)

	return (
		<ScrollView
			contentContainerClassName="gap-8 p-4 pb-10"
			refreshControl={usePull(refresh)}
		>
			{inProgress.length ? (
				<Section title="in progress" icon={CookingPotIcon}>
					<Grid>{inProgress.map(tile)}</Grid>
				</Section>
			) : null}
			{drafts.length ? (
				<Section title="drafts" icon={PencilSimpleLineIcon}>
					{drafts.map((recipe) => (
						<Draft key={recipe.id} recipe={recipe} />
					))}
				</Section>
			) : null}
			<Section title="your recipes" icon={UserIcon}>
				<Grid>
					<AddTile />
					{own.map(tile)}
				</Grid>
			</Section>
			{saved.length ? (
				<Section
					title="saved recipes"
					icon={BookmarkSimpleIcon}
					tint={color.eggplant}
				>
					<Grid>{saved.map(tile)}</Grid>
				</Section>
			) : null}
		</ScrollView>
	)
}

const Section = ({
	title,
	icon: Mark,
	tint = color.ink,
	children,
}: {
	title: string
	icon: Icon
	tint?: string
	children: ReactNode
}) => (
	<View className="gap-3">
		<View className="flex-row items-center gap-2">
			<Mark
				size={20}
				weight={tint === color.ink ? 'bold' : 'fill'}
				color={tint}
			/>
			<Text accessibilityRole="header" className="text-lg font-bold">
				{title}
			</Text>
		</View>
		{children}
	</View>
)

const Grid = ({ children }: { children: ReactNode }) => (
	<View className="flex-row flex-wrap justify-between gap-y-5">{children}</View>
)

const cell = 'w-[48.5%]'

const AddTile = () => (
	<Link href="/new" asChild>
		<Pressable
			accessibilityRole="link"
			className={twMerge(
				cell,
				'border-foreground/30 aspect-square items-center justify-center gap-2 rounded-xl border border-dashed active:opacity-60',
			)}
		>
			<View className="border-foreground/40 size-10 items-center justify-center rounded-full border-2 border-dashed">
				<PlusIcon size={18} weight="bold" color={color.muted} />
			</View>
			<Text className="text-muted-foreground text-sm font-bold">
				add a recipe
			</Text>
		</Pressable>
	</Link>
)

// Who else can see a recipe of yours. A private one goes unmarked: most are.
const seenBy = {
	private: undefined,
	unlisted: { label: 'by link', icon: LinkSimpleIcon },
	public: { label: 'public', icon: GlobeHemisphereWestIcon },
}

function Tile({
	recipe,
	ready,
	onUnsave,
}: {
	recipe: ShelfRecipe
	ready: Readiness | undefined
	// Saved from someone else, it can be taken off from its corner.
	onUnsave?: () => void
}) {
	const seen = seenBy[recipe.visibility ?? 'private']

	return (
		<View className={cell}>
			<Link
				href={{ pathname: '/recipe/[id]', params: { id: recipe.id } }}
				asChild
			>
				<Pressable
					accessibilityRole="link"
					accessibilityLabel={
						onUnsave || !seen ? recipe.title : `${recipe.title}, ${seen.label}`
					}
					className="gap-1 active:opacity-70"
				>
					<View className="mb-1 overflow-hidden rounded-xl">
						<RecipePicture
							id={recipe.id}
							title={recipe.title}
							imageUrl={recipe.imageUrl}
							glyph={48}
							className="aspect-square w-full"
						/>
						{ready ? (
							<ReadyBar
								ready={ready}
								className="bg-card absolute inset-x-0 bottom-0 rounded-none"
							/>
						) : null}
						{onUnsave || !seen ? null : (
							<View className="bg-card/90 border-border absolute top-1.5 left-1.5 size-7 items-center justify-center rounded-md border">
								<seen.icon size={14} weight="bold" color={color.ink} />
							</View>
						)}
					</View>
					<Text numberOfLines={2} className="text-sm font-semibold">
						{recipe.title}
					</Text>
					{recipe.totalMinutes ? (
						<Text className="text-muted-foreground text-sm">
							{formatMinutes(recipe.totalMinutes)}
						</Text>
					) : null}
				</Pressable>
			</Link>
			{onUnsave ? (
				<SaveChip title={recipe.title} saved onPress={onUnsave} />
			) : null}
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
					{progressOf(recipe.written)}
				</Text>
			</View>
			<ArrowRightIcon size={14} weight="bold" color={color.muted} />
		</Pressable>
	</Link>
)
