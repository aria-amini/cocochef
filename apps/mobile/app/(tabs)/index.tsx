import { homeDinners } from '@cocochef/shared/cooking/home-dinners'
import { useInProgress } from '@cocochef/shared/cooking/use-plans'
import {
	type DinnerPicks,
	noDinnerPicks,
	useDinnerPicks,
} from '@cocochef/shared/discover/use-dinner-picks'
import { useQuery } from '@tanstack/react-query'
import { Tabs } from 'expo-router'
import { MagnifyingGlassIcon } from 'phosphor-react-native'
import { useState } from 'react'
import { FlatList, View } from 'react-native'

import { homeNow } from '@/lib/home/server'
import { AccountButton } from '~/components/account-button'
import { ChoiceChips } from '~/components/choice-chips'
import { CountryPicks } from '~/components/country-picks'
import { DishesPending, DishTile } from '~/components/dinner-grid'
import { FoodPicks } from '~/components/food-picks'
import { MoreButton, PageSection } from '~/components/page-section'
import { openSearch, SearchBox } from '~/components/search-box'
import { Broken, Button, IconButton, Loading, Text } from '~/components/ui'
import { CookingUpNext, InProgress, RecipeUpNext } from '~/components/up-next'
import { usePull, useRefresh } from '~/lib/kitchen'
import { useMoreAsScrolled } from '~/lib/more-as-scrolled'
import { color } from '~/lib/theme'

type Now = Awaited<ReturnType<typeof homeNow>>

export default function HomeTab() {
	// Under the groceries' key, so a tick on the list counts here too.
	const now = useQuery({
		queryKey: ['groceries', 'home'],
		queryFn: () => homeNow(),
	})

	if (now.data) return <Home now={now.data} />

	return (
		<>
			<Tabs.Screen options={{ headerRight: () => <AccountButton /> }} />
			{now.isPending ? (
				<Loading />
			) : (
				<Broken error={now.error} retry={() => void now.refetch()} />
			)}
		</>
	)
}

// What comes next leads. With no dinner picked, that is dinners to choose from,
// by why to make one. Once one is, it is the dinner, with the way to shop for it
// and then to cook it; and what else could be made comes after.
function Home({ now }: { now: Now }) {
	const refresh = useRefresh(
		'plans',
		'pantry',
		'popular-recipes',
		'groceries',
		'dinner-rows',
	)

	const plans = useInProgress(true, now.plans).data ?? []

	const { any, lead, cooking, cookingPlan, rest, started } = homeDinners(
		now.cooking,
		plans,
	)

	const [picks, onPicks] = useState<DinnerPicks>(noDinnerPicks)

	const dinners = useDinnerPicks({
		foods: now.foods,
		started,
		picks,
		onPicks,
		refresh,
	})

	const { title, reason, all, dishes, lotsRead, failed, showMore } = dinners

	const scrolled = useMoreAsScrolled(
		showMore,
		`${reason} ${dishes.length} ${lotsRead} ${dinners.loading}`,
	)

	const pull = usePull(refresh)

	const dinner = any ? (
		<PageSection title="your dinners">
			{cooking ? (
				<CookingUpNext cooking={cooking} planned={cookingPlan} />
			) : lead ? (
				<RecipeUpNext key={lead.recipeId} planned={lead} foods={now.foods} />
			) : null}
			<InProgress recipes={rest} foods={now.foods} />
		</PageSection>
	) : null

	const ideas =
		dinners.isPending || reason ? (
			<PageSection
				title={title}
				end={
					all ? (
						<MoreButton
							label="all of these recipes"
							onPress={() => openSearch(all)}
						>
							all
						</MoreButton>
					) : null
				}
			>
				{reason ? (
					<ChoiceChips
						label="why"
						choices={dinners.reasons}
						picked={reason}
						onPick={dinners.setReason}
					/>
				) : null}
				{reason === 'country' ? <CountryPicks {...dinners.country} /> : null}
				{reason === 'uses' ? (
					<>
						<FoodPicks {...dinners.food} />
						{dinners.food.note ? (
							<Text className="text-muted-foreground">{dinners.food.note}</Text>
						) : null}
					</>
				) : null}
				{dinners.isPending || dinners.loading ? <DishesPending /> : null}
			</PageSection>
		) : null

	return (
		<View className="flex-1">
			<Tabs.Screen
				options={{
					headerRight: () => (
						<View className="flex-row items-center gap-1">
							{/* Finding a recipe isn't what's next, so it's only its glass. */}
							{any ? (
								<IconButton
									icon={MagnifyingGlassIcon}
									size={24}
									label="find a recipe"
									tint={color.frameInk}
									onPress={() => openSearch()}
								/>
							) : null}
							<AccountButton />
						</View>
					),
				}}
			/>
			{any ? null : <SearchBox />}
			<FlatList
				data={dinners.loading ? [] : dishes}
				numColumns={2}
				keyExtractor={(dish) => dish.recipeId}
				renderItem={({ item }) => <DishTile dish={item} />}
				columnWrapperStyle={{ justifyContent: 'space-between' }}
				contentContainerClassName="gap-5 px-6 pt-6 pb-10"
				ListHeaderComponent={
					<View className="gap-7">
						{dinner}
						{ideas}
					</View>
				}
				ListFooterComponent={
					failed ? (
						<View accessibilityRole="alert" className="items-start gap-3">
							<Text>{failed.says}</Text>
							<Button quiet onPress={failed.retry}>
								try again
							</Button>
						</View>
					) : showMore && dishes.length ? (
						<Text className="text-muted-foreground text-sm font-semibold">
							more recipes…
						</Text>
					) : undefined
				}
				automaticallyAdjustKeyboardInsets
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				refreshControl={pull}
				{...scrolled}
			/>
		</View>
	)
}
