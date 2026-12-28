import type { ReactNode } from 'react'
import { View } from 'react-native'

import { Text } from '~/components/ui'

// The name over a part of a form, with what can be done to all of it across.
export const SectionTitle = ({
	children,
	end,
}: {
	children: string
	end?: ReactNode
}) => (
	<View className="min-h-9 flex-row items-center justify-between">
		<Text accessibilityRole="header" className="text-lg font-semibold">
			{children}
		</Text>
		{end}
	</View>
)
