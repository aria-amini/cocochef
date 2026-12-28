import {
	useInProgressRow,
	type Planned,
} from '@cocochef/shared/cooking/use-in-progress-row'
import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import { Link } from 'expo-router'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { AnyLeft } from '~/components/done-cooking'
import { Menu } from '~/components/menu'
import { ReadinessMark } from '~/components/readiness'
import { RecipePicture } from '~/components/recipe-picture'
import { Button, Text } from '~/components/ui'

// The recipes being shopped for and still to cook, each with how far along
// its shop is.
export function InProgress() {
	const recipes = useInProgress(true).data

	if (!recipes?.length) return null

	return (
		<View className="gap-3">
			<View className="flex-row items-baseline justify-between">
				<Text accessibilityRole="header" className="text-lg font-semibold">
					in progress
				</Text>
				<Text className="text-muted-foreground text-sm font-bold tabular-nums">
					{recipes.length}
				</Text>
			</View>
			<View className="bg-card border-border rounded-xl border px-4">
				{recipes.map((planned, index) => (
					<Row key={planned.recipeId} planned={planned} first={index === 0} />
				))}
			</View>
		</View>
	)
}

function Row({ planned, first }: { planned: Planned; first: boolean }) {
	const { readiness, skipping, askedSince, keep, drop, done } =
		useInProgressRow(planned)

	return (
		<View className={twMerge('border-border gap-3 py-3', !first && 'border-t')}>
			<View className="flex-row items-center gap-2">
				<Link
					href={{
						pathname: '/recipe/[id]',
						params: { id: planned.recipeId },
					}}
					asChild
				>
					<Pressable
						accessibilityRole="link"
						className="flex-1 flex-row items-center gap-3 active:opacity-60"
					>
						<RecipePicture
							id={planned.recipeId}
							title={planned.title}
							imageUrl={planned.imageUrl}
							glyph={26}
							className="size-14"
						/>
						<View className="flex-1 items-start gap-1">
							<Text numberOfLines={1} className="font-bold">
								{planned.title}
							</Text>
							{readiness ? (
								<ReadinessMark
									state={readiness.state}
									label={readiness.label}
								/>
							) : null}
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
					items={[
						{ label: 'done cooking', onPress: done.start },
						{ label: 'remove', onPress: drop },
					]}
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
						<Button quiet small onPress={drop}>
							no, remove it
						</Button>
					</View>
				</View>
			) : null}
			{done.asking ? (
				<AnyLeft
					fresh={done.fresh}
					onClose={done.stopAsking}
					onDone={(usedUp) => void done.finish(usedUp)}
				/>
			) : null}
		</View>
	)
}
