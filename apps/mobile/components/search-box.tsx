import type { Search } from '@cocochef/shared/discover/use-dinner-picks'
import { router } from 'expo-router'
import { MagnifyingGlassIcon } from 'phosphor-react-native'
import { Pressable, View } from 'react-native'

import { Text } from '~/components/ui'
import { color } from '~/lib/theme'

// Opens the search over the page, blank or already asked.
export const openSearch = (search?: Search) =>
	router.push({
		pathname: '/search',
		params: search
			? { words: search.words, filters: JSON.stringify(search.filters) }
			: {},
	})

// The way to any recipe, at the head of a tab: a tap opens the search itself.
export const SearchBox = () => (
	<View className="bg-frame px-6 pt-1 pb-5">
		<Pressable
			accessibilityRole="search"
			accessibilityLabel="find a recipe"
			onPress={() => openSearch()}
			className="bg-card min-h-14 flex-row items-center gap-2.5 rounded-xl px-4 active:opacity-80"
		>
			<MagnifyingGlassIcon size={20} weight="bold" color={color.ink} />
			<Text className="text-muted-foreground text-lg">search any recipe</Text>
		</Pressable>
	</View>
)
