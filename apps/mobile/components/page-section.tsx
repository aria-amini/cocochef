import { CaretRightIcon } from 'phosphor-react-native'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { Text } from '~/components/ui'
import { color } from '~/lib/theme'

// One part of a page: its name, the way to all of it across from that, and
// what it holds.
export const PageSection = ({
	title,
	end,
	children,
}: {
	title: string
	end?: ReactNode
	children: ReactNode
}) => (
	<View className="gap-3">
		<View className="min-h-9 flex-row items-center justify-between gap-3">
			<Text accessibilityRole="header" className="shrink text-xl font-bold">
				{title}
			</Text>
			{end}
		</View>
		{children}
	</View>
)

export const MoreButton = ({
	children,
	label,
	onPress,
}: {
	children: string
	label: string
	onPress: () => void
}) => (
	<Pressable
		accessibilityRole="button"
		accessibilityLabel={label}
		hitSlop={8}
		onPress={onPress}
		className="min-h-9 flex-row items-center gap-1 active:opacity-60"
	>
		<Text className="text-secondary-foreground font-semibold">{children}</Text>
		<CaretRightIcon size={14} weight="bold" color={color.eggplant} />
	</Pressable>
)
