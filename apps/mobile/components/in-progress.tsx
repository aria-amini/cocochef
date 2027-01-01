import {
	useInProgressRow,
	type Planned,
} from '@cocochef/shared/cooking/use-in-progress-row'
import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import { cookBy } from '@cocochef/shared/pantry/use-soon'
import { Link, useRouter } from 'expo-router'
import { TimerIcon } from 'phosphor-react-native'
import { Pressable, View } from 'react-native'

import type { homeNow } from '@/lib/home/server'
import { Menu } from '~/components/menu'
import { RecipePicture } from '~/components/recipe-picture'
import { StageBadge } from '~/components/stage-badge'
import { Button, Text } from '~/components/ui'
import { color } from '~/lib/theme'

type Foods = Awaited<ReturnType<typeof homeNow>>['foods']

// The dinners picked, each with how far along it is and the way on. The one on
// the stove leads the screen by itself.
export function InProgress({
	foods,
	cooking,
}: {
	foods: Foods
	cooking: string | undefined
}) {
	const recipes = useInProgress(true).data?.filter(
		(planned) => planned.recipeId !== cooking,
	)

	if (!recipes?.length) return null

	return (
		<View className="gap-3">
			{recipes.map((planned) => (
				<Dinner key={planned.recipeId} planned={planned} foods={foods} />
			))}
		</View>
	)
}

function Dinner({ planned, foods }: { planned: Planned; foods: Foods }) {
	const { stage, listed, skipping, askedSince, keep, drop } =
		useInProgressRow(planned)

	const router = useRouter()
	const buying = stage?.at === 'buy' && listed > 0
	const by = stage?.at === 'ready' && cookBy(planned.ingredients, foods)

	const recipe = {
		pathname: '/recipe/[id]',
		params: { id: planned.recipeId },
	} as const

	return (
		<View className="bg-card border-border gap-3 rounded-xl border p-3">
			<View className="flex-row items-start gap-1">
				<Link href={recipe} asChild>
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
							{/* What's on the list is on its button. */}
							{stage && !buying ? <StageBadge stage={stage} /> : null}
							{skipping ? (
								<Text className="text-muted-foreground text-xs font-semibold">
									{skipping}
								</Text>
							) : null}
						</View>
					</Pressable>
				</Link>
				<Menu
					label={`${planned.title} options`}
					items={[{ label: 'remove', onPress: () => void drop() }]}
				/>
			</View>
			{askedSince ? (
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
			) : null}
			{by ? (
				<View className="flex-row items-start gap-2">
					<View className="mt-0.5">
						<TimerIcon size={18} weight="bold" color={color.ink} />
					</View>
					<Text className="flex-1">
						<Text className="font-semibold">{by.when}</Text>
						<Text className="text-muted-foreground">
							, use the {by.food} first
						</Text>
					</Text>
				</View>
			) : null}
			{stage ? (
				<View className="flex-row gap-2">
					<Button
						quiet={buying}
						className="flex-1"
						onPress={() => router.push(recipe)}
					>
						{stage.at === 'cooking' ? 'keep cooking' : 'go to recipe'}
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
			) : null}
		</View>
	)
}
