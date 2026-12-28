import { Image } from 'expo-image'
import { View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Text } from '~/components/ui'

// The cook's photo when there is one, otherwise their initial on yolk.
export const Avatar = ({
	name,
	src,
	className,
}: {
	name: string
	src: string | null | undefined
	className?: string
}) => (
	<View
		className={twMerge(
			'border-border bg-kitchen-yolk items-center justify-center overflow-hidden rounded-md border',
			className,
		)}
	>
		{src ? (
			<Image
				source={src}
				style={{ width: '100%', height: '100%' }}
				contentFit="cover"
				accessible={false}
			/>
		) : (
			<Text className="font-bold">{name.charAt(0).toUpperCase()}</Text>
		)}
	</View>
)
