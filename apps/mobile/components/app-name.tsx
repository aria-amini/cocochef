import { Image } from 'expo-image'
import { View } from 'react-native'

import minne from '~/assets/minne.webp'
import { Text } from '~/components/ui'

// The app's name beside Aria's drawing of Minne, whose lines are white: it only
// goes on the blue.
export const AppName = () => (
	<View
		accessible
		accessibilityRole="header"
		accessibilityLabel="cocochef"
		className="ml-6 flex-row items-center gap-2"
	>
		<Image
			source={minne}
			style={{ width: 38, height: 40 }}
			contentFit="contain"
		/>
		<Text className="text-frame-foreground text-2xl font-extrabold tracking-tight">
			cocochef
		</Text>
	</View>
)

// Where the cook is, as large as the website says it.
export const TabName = ({ children }: { children: string }) => (
	<Text
		accessibilityRole="header"
		numberOfLines={1}
		className="text-frame-foreground ml-6 text-3xl font-bold tracking-tight"
	>
		{children}
	</Text>
)
