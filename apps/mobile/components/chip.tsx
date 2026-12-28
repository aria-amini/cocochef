import { Pressable } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Text } from '~/components/ui'

// A small choice in a row of them.
export function Chip({
	children,
	on = false,
	onPress,
}: {
	children: string
	on?: boolean
	onPress: () => void
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ selected: on }}
			hitSlop={4}
			onPress={onPress}
			className={twMerge(
				'bg-secondary min-h-9 justify-center rounded-md px-3 active:opacity-60',
				on && 'bg-kitchen-yolk/60',
			)}
		>
			<Text className="text-sm font-bold">{children}</Text>
		</Pressable>
	)
}
