import { Image } from 'expo-image'
import { UserIcon } from 'phosphor-react-native'
import { View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { color } from '~/lib/theme'

// The cook's photo when there is one, otherwise a person on yolk.
export const Avatar = ({
	src,
	size,
	className,
}: {
	src: string | null | undefined
	size: number
	className?: string
}) => (
	<View
		style={{ width: size, height: size }}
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
			<UserIcon weight="fill" size={size * 0.6} color={color.ink} />
		)}
	</View>
)
