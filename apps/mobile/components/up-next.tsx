import type { Stage } from '@cocochef/shared/cooking/stage'
import {
	type Planned,
	useInProgressRow,
} from '@cocochef/shared/cooking/use-in-progress-row'
import { usePlanWrites } from '@cocochef/shared/cooking/use-plans'
import type { KitchenFood } from '@cocochef/shared/pantry/use-food-picks'
import { cookBy } from '@cocochef/shared/pantry/use-soon'
import { Link, useRouter } from 'expo-router'
import { TimerIcon } from 'phosphor-react-native'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import type { homeNow } from '@/lib/home/server'
import { Menu } from '~/components/menu'
import { ProgressPips } from '~/components/progress-pips'
import { RecipePicture } from '~/components/recipe-picture'
import { SiteName } from '~/components/site-name'
import { StageBadge } from '~/components/stage-badge'
import { Button, Text } from '~/components/ui'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

const pageOf = (id: string) =>
	({ pathname: '/recipe/[id]', params: { id } }) as const

// The same, open at its steps.
const stepsOf = (id: string) =>
	({ pathname: '/recipe/[id]', params: { id, at: 'steps' } }) as const

// The one dinner home leads with: a big photo over its name, and what's next.
function DishCard({
	dish,
	badge,
	onRemove,
	children,
}: {
	dish: {
		recipeId: string
		title: string
		imageUrl: string | null
		sourceUrl: string | null
		siteName?: string | undefined
	}
	badge: ReactNode
	onRemove: () => void
	children: ReactNode
}) {
	const { recipeId, title, imageUrl } = dish

	return (
		<View className="bg-card border-border overflow-hidden rounded-xl border">
			<Link href={pageOf(recipeId)} asChild>
				<Pressable
					accessibilityElementsHidden
					className="aspect-2/1 w-full active:opacity-80"
				>
					<RecipePicture
						key={recipeId}
						id={recipeId}
						title={title}
						imageUrl={imageUrl}
						glyph={72}
						width={800}
						className="size-full rounded-none border-0"
					/>
				</Pressable>
			</Link>
			<View className="gap-4 p-4">
				<View className="flex-row items-start gap-2">
					<View className="flex-1 items-start gap-1.5">
						<Link href={pageOf(recipeId)} asChild>
							<Pressable accessibilityRole="link" className="active:opacity-60">
								<Text
									numberOfLines={2}
									className="text-xl leading-tight font-bold"
								>
									{title.toLowerCase()}
								</Text>
							</Pressable>
						</Link>
						<SiteName url={dish.sourceUrl} name={dish.siteName} />
						{badge}
					</View>
					<Menu
						label={`${title} options`}
						items={[{ label: 'remove', onPress: onRemove }]}
					/>
				</View>
				{children}
			</View>
		</View>
	)
}

// What home leads with once a recipe is started and shopped for: how far along
// it is, and the way to cook it.
export function RecipeUpNext({
	planned,
	foods,
}: {
	planned: Planned
	foods: readonly KitchenFood[]
}) {
	const row = useInProgressRow(planned)

	return (
		<DishCard
			dish={planned}
			badge={<Badge {...row} />}
			onRemove={() => void row.drop()}
		>
			<CookBy planned={planned} row={row} foods={foods} />
			{row.skipping ? (
				<Text className="text-muted-foreground text-sm">{row.skipping}</Text>
			) : null}
			<StillMaking {...row} />
			<NextStep recipeId={planned.recipeId} {...row} />
		</DishCard>
	)
}

// A recipe on the stove: the step it is on, and the way back.
export function CookingUpNext({
	cooking,
	planned,
}: {
	cooking: NonNullable<Awaited<ReturnType<typeof homeNow>>['cooking']>
	planned: Planned | undefined
}) {
	const router = useRouter()

	const card = (remove: () => void) => (
		<DishCard
			dish={cooking}
			badge={<StageBadge stage={{ at: 'cooking', label: 'cooking' }} />}
			onRemove={remove}
		>
			{cooking.steps ? (
				<ProgressPips
					done={cooking.step === null ? cooking.steps : cooking.on - 1}
					all={cooking.steps}
				/>
			) : null}
			{cooking.step ? (
				<View className="gap-0.5">
					<Text className="text-muted-foreground text-sm">
						step {cooking.on} of {cooking.steps}
					</Text>
					<Text numberOfLines={3}>{cooking.step}</Text>
				</View>
			) : null}
			<Button
				className="min-h-14"
				onPress={() => router.push(stepsOf(cooking.recipeId))}
			>
				keep cooking
			</Button>
		</DishCard>
	)

	return planned ? (
		<WithDrop planned={planned}>{card}</WithDrop>
	) : (
		<WithoutPlan recipeId={cooking.recipeId}>{card}</WithoutPlan>
	)
}

type Card = { children: (remove: () => void) => ReactNode }

function WithDrop({ planned, children }: Card & { planned: Planned }) {
	const { drop } = useInProgressRow(planned)

	return children(() => void drop())
}

// On the stove from a step ticked, never planned: only its ticks go.
function WithoutPlan({ recipeId, children }: Card & { recipeId: string }) {
	const plans = usePlanWrites()

	return children(
		() =>
			void plans
				.drop(recipeId)
				.catch(() => toast.error("couldn't save that — try again")),
	)
}

// The dinners picked, all alike, each saying how far along it is and ready to
// cook once its food is here.
export const InProgress = ({
	recipes,
	foods,
}: {
	recipes: readonly Planned[]
	foods: readonly KitchenFood[]
}) =>
	recipes.length ? (
		<View className="gap-3">
			{recipes.map((planned) => (
				<Dinner key={planned.recipeId} planned={planned} foods={foods} />
			))}
		</View>
	) : null

function Dinner({
	planned,
	foods,
}: {
	planned: Planned
	foods: readonly KitchenFood[]
}) {
	const row = useInProgressRow(planned)

	return (
		<View className="bg-card border-border gap-3 rounded-xl border p-3">
			<View className="flex-row items-start gap-1">
				<Link href={pageOf(planned.recipeId)} asChild>
					<Pressable
						accessibilityRole="link"
						className="flex-1 flex-row items-start gap-3 active:opacity-60"
					>
						<RecipePicture
							id={planned.recipeId}
							title={planned.title}
							imageUrl={planned.imageUrl}
							glyph={30}
							className="size-20"
						/>
						<View className="flex-1 gap-1">
							<Text numberOfLines={2} className="leading-tight font-bold">
								{planned.title.toLowerCase()}
							</Text>
							<SiteName url={planned.sourceUrl} name={planned.siteName} />
							<Badge {...row} />
							{row.skipping ? (
								<Text className="text-muted-foreground text-xs font-semibold">
									{row.skipping}
								</Text>
							) : null}
						</View>
					</Pressable>
				</Link>
				<Menu
					label={`${planned.title} options`}
					items={[{ label: 'remove', onPress: () => void row.drop() }]}
				/>
			</View>
			<StillMaking {...row} />
			<CookBy planned={planned} row={row} foods={foods} />
			<NextStep recipeId={planned.recipeId} {...row} />
		</View>
	)
}

type Row = ReturnType<typeof useInProgressRow>

// What's on the list is on its button.
const Badge = ({ stage, listed }: Pick<Row, 'stage' | 'listed'>) =>
	stage && !(stage.at === 'buy' && listed) ? <StageBadge stage={stage} /> : null

// In progress a long time, it's asked about.
const StillMaking = ({
	askedSince,
	keep,
	drop,
}: Pick<Row, 'askedSince' | 'keep' | 'drop'>) =>
	askedSince ? (
		<View className="gap-2">
			<Text className="text-sm font-semibold">
				still making it?{' '}
				<Text className="text-muted-foreground text-sm">
					started {askedSince}
				</Text>
			</Text>
			<View className="flex-row gap-2">
				<Button quiet small onPress={keep}>
					yes
				</Button>
				<Button quiet small onPress={() => void drop()}>
					no, remove it
				</Button>
			</View>
		</View>
	) : null

// How long there is to cook it: until the first of its food goes off.
function CookBy({
	planned,
	row,
	foods,
}: {
	planned: Planned
	row: Row
	foods: readonly KitchenFood[]
}) {
	const by = row.stage?.at === 'ready' && cookBy(planned.ingredients, foods)

	if (!by) return null

	return (
		<View className="flex-row items-start gap-2">
			<View className="mt-0.5">
				<TimerIcon size={18} weight="bold" color={color.ink} />
			</View>
			<Text className="flex-1">
				<Text className="font-semibold">{by.when}</Text>
				<Text className="text-muted-foreground">, use the {by.food} first</Text>
			</Text>
		</View>
	)
}

// Where a dinner's buttons go: its recipe, and the grocery list while it has
// food for it, which is next, so it's the solid one. With none listed yet, the
// recipe's page is where it's added. Neither starts anything: cooking starts on
// the recipe's own page.
function NextStep({
	recipeId,
	stage,
	listed,
}: {
	recipeId: string
	stage: Stage | undefined
	// How much of its food is waiting on the list.
	listed: number
}) {
	const router = useRouter()

	if (!stage) return null

	if (stage.at === 'cooking')
		return (
			<Button onPress={() => router.push(stepsOf(recipeId))}>
				keep cooking
			</Button>
		)

	const buying = stage.at === 'buy' && listed > 0

	return (
		<View className="flex-row gap-2">
			<Button
				quiet={buying}
				className="flex-1"
				onPress={() => router.push(pageOf(recipeId))}
			>
				go to recipe
			</Button>
			{buying ? (
				<Button
					className="flex-1"
					onPress={() => router.navigate('/groceries')}
				>
					{`go to groceries · ${listed}`}
				</Button>
			) : null}
		</View>
	)
}
