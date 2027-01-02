import type { Dish } from '@cocochef/shared/discover/ideas'
import { Link } from 'expo-router'
import { Pressable, View } from 'react-native'

import { RecipePicture } from '~/components/recipe-picture'
import { SiteName } from '~/components/site-name'
import { Text } from '~/components/ui'

const cell = 'w-[48.5%]'

// A dish to choose, two across.
export const DishTile = ({ dish }: { dish: Dish }) => (
	<Link
		href={{ pathname: '/recipe/[id]', params: { id: dish.recipeId } }}
		asChild
	>
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={[dish.title, dish.siteName, dish.detail]
				.filter(Boolean)
				.join(', ')}
			className={`${cell} gap-1.5 active:opacity-70`}
		>
			<RecipePicture
				id={dish.recipeId}
				title={dish.title}
				imageUrl={dish.imageUrl}
				className="aspect-4/3 w-full border-0"
			/>
			<View className="gap-1">
				<Text numberOfLines={2} className="leading-tight font-semibold">
					{dish.title.toLowerCase()}
				</Text>
				<SiteName url={dish.url} name={dish.siteName} />
				{dish.detail ? (
					<Text className="text-muted-foreground text-sm">{dish.detail}</Text>
				) : null}
			</View>
		</Pressable>
	</Link>
)

// Dishes on their way.
export const DishesPending = () => (
	<View
		accessibilityLabel="loading dinners"
		className="flex-row flex-wrap justify-between gap-y-5"
	>
		{[0, 1, 2, 3].map((each) => (
			<View key={each} className={`${cell} gap-2`}>
				<View className="bg-muted aspect-4/3 w-full rounded-xl" />
				<View className="bg-muted h-4 w-28 rounded-full" />
				<View className="bg-muted h-3.5 w-16 rounded-full" />
			</View>
		))}
	</View>
)
