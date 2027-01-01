import * as Haptics from 'expo-haptics'
import { TrashIcon } from 'phosphor-react-native'
import { useRef, type ReactNode } from 'react'
import { View } from 'react-native'
import Swipeable, {
	type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable'
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
	ReduceMotion,
} from 'react-native-reanimated'

import { Text } from '~/components/ui'
import { color } from '~/lib/theme'

const slide = LinearTransition.duration(250).reduceMotion(ReduceMotion.System)

// A row that slides to its new place, and goes when it's swiped left. The
// toast brings it back.
export function SwipeRow({
	says,
	off = false,
	onSwipe,
	children,
}: {
	// What letting go does.
	says: string
	// Being typed in, a slide picks out words.
	off?: boolean
	onSwipe: () => void
	children: ReactNode
}) {
	const row = useRef<SwipeableMethods>(null)

	return (
		<Animated.View
			layout={slide}
			entering={FadeIn.duration(200)}
			exiting={FadeOut.duration(150)}
		>
			<Swipeable
				ref={row}
				enabled={!off}
				friction={1.5}
				rightThreshold={80}
				overshootRight
				renderRightActions={() => (
					<View className="bg-kitchen-tomato w-28 flex-row items-center justify-end gap-2 pr-5">
						<TrashIcon size={18} weight="bold" color={color.card} />
						<Text className="text-destructive-foreground text-sm font-bold">
							{says}
						</Text>
					</View>
				)}
				onSwipeableWillOpen={() => {
					void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
					row.current?.close()
					onSwipe()
				}}
			>
				{children}
			</Swipeable>
		</Animated.View>
	)
}
