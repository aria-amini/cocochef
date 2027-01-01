import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { Link, Tabs } from 'expo-router'
import { ArrowRightIcon, ShoppingCartIcon } from 'phosphor-react-native'
import { useState } from 'react'
import { Pressable, View } from 'react-native'

import { homeNow } from '@/lib/home/server'
import { AccountButton } from '~/components/account-button'
import { Finder } from '~/components/finder'
import { InProgress } from '~/components/in-progress'
import { ProgressPips } from '~/components/progress-pips'
import { RecipePicture } from '~/components/recipe-picture'
import { Text } from '~/components/ui'
import { useRefresh } from '~/lib/kitchen'
import { serverUrl } from '~/lib/server'
import { color } from '~/lib/theme'

type Now = Awaited<ReturnType<typeof homeNow>>

export default function Home() {
	const refresh = useRefresh('plans', 'popular-recipes', 'groceries')

	return (
		<>
			<Tabs.Screen options={{ headerRight: () => <AccountButton /> }} />
			<Finder header={<Lead />} refresh={refresh} />
		</>
	)
}

const weekday = new Intl.DateTimeFormat('en', { weekday: 'long' })

// The part of the day, as a cook says it.
const partOfDay = (hour: number) =>
	hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'

// What the cook is in the middle of leads: a recipe still cooking, then a
// shop under way. Finding something to cook is below.
function Lead() {
	const [today] = useState(() => new Date())

	// Under the groceries' key, so a tick on the list counts here too.
	const now = useQuery({
		queryKey: ['groceries', 'home'],
		queryFn: () => homeNow(),
	}).data

	const inProgress = useInProgress(true).data?.length ?? now?.inProgress ?? 0

	// Recipes in progress say what's on the list for each, so the list's own
	// bar only shows once the shop is under way, or for lines none of them
	// asks for.
	const shopping =
		now?.shopping && (!inProgress || now.loose > 0 || now.shopping.inCart > 0)
			? now.shopping
			: null

	return (
		<View className="gap-6 pb-3">
			<View className="flex-row items-center gap-3">
				<Image
					source={`${serverUrl}/chef-cat.webp`}
					style={{ width: 62, height: 64 }}
					contentFit="contain"
					accessible={false}
				/>
				<View className="bg-card border-border flex-1 rounded-xl border px-4 py-3">
					{shopping && !now?.cooking ? null : (
						<Text className="text-muted-foreground text-sm font-semibold">
							it&apos;s {weekday.format(today).toLowerCase()}{' '}
							{partOfDay(today.getHours())},
						</Text>
					)}
					<Text accessibilityRole="header" className="text-xl font-bold">
						{now?.cooking
							? 'still cooking'
							: shopping
								? 'finish shopping'
								: 'what are you making?'}
					</Text>
				</View>
			</View>
			{now?.cooking ? (
				<StillCooking cooking={now.cooking} />
			) : shopping ? (
				<Shopping shopping={shopping} />
			) : null}
			<InProgress foods={now?.foods ?? []} cooking={now?.cooking?.recipeId} />
		</View>
	)
}

const Progress = ({ done, of }: { done: number; of: number }) => (
	<View className="bg-foreground/10 h-2 flex-1 overflow-hidden rounded-full">
		<View
			className="bg-kitchen-basil h-full rounded-full"
			style={{ width: `${(done / Math.max(1, of)) * 100}%` }}
		/>
	</View>
)

// The recipe being cooked: the step it is on, the one after, and the way back
// to it.
function StillCooking({ cooking }: { cooking: NonNullable<Now['cooking']> }) {
	const started = Math.max(1, cooking.minutesIn)

	return (
		<Link
			href={{ pathname: '/recipe/[id]', params: { id: cooking.recipeId } }}
			asChild
		>
			<Pressable
				accessibilityRole="link"
				className="bg-kitchen-basil/10 border-kitchen-basil/35 gap-4 rounded-xl border p-4 active:opacity-60"
			>
				<View className="flex-row items-center gap-3">
					<RecipePicture
						id={cooking.recipeId}
						title={cooking.title}
						imageUrl={cooking.imageUrl}
						glyph={28}
						className="size-14"
					/>
					<View className="flex-1">
						<Text numberOfLines={1} className="text-lg font-bold">
							{cooking.title}
						</Text>
						<Text className="text-muted-foreground text-sm font-semibold">
							step {cooking.on} of {cooking.steps} · started{' '}
							{started < 60
								? `${started} min ago`
								: `${Math.round(started / 60)} h ago`}
						</Text>
					</View>
				</View>
				<ProgressPips
					done={cooking.step === null ? cooking.steps : cooking.on - 1}
					all={cooking.steps}
				/>
				{cooking.step ? (
					<Text numberOfLines={3}>
						<Text className="font-bold">{cooking.on} </Text>
						{cooking.step}
					</Text>
				) : null}
			</Pressable>
		</Link>
	)
}

// A shop under way, in one line: how far along, and the way to the list.
const Shopping = ({ shopping }: { shopping: NonNullable<Now['shopping']> }) => (
	<Link href="/groceries" asChild>
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={`groceries: ${shopping.inCart} of ${shopping.total} in the cart`}
			className="bg-kitchen-yolk/15 border-kitchen-yolk/60 min-h-14 flex-row items-center gap-3 rounded-xl border px-4 active:opacity-60"
		>
			<ShoppingCartIcon size={18} weight="bold" color={color.ink} />
			<Text className="text-sm font-bold tabular-nums">
				{shopping.inCart} of {shopping.total} in the cart
			</Text>
			<Progress done={shopping.inCart} of={shopping.total} />
			<ArrowRightIcon size={14} weight="bold" color={color.ink} />
		</Pressable>
	</Link>
)
