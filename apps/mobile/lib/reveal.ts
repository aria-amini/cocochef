import { useCallback, useEffect, useRef } from 'react'
import {
	Keyboard,
	TextInput,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
} from 'react-native'
import type Animated from 'react-native-reanimated'
import type { useAnimatedRef } from 'react-native-reanimated'

// Scrolls the field in use clear of the keyboard and the bar over it. iOS does
// this by itself only for a list that reaches the screen's bottom.
export function useReveal(
	scroller: ReturnType<typeof useAnimatedRef<Animated.ScrollView>>,
	// Whether a field in this list is what the keyboard is up for.
	on = true,
) {
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
	const offset = useRef(0)

	const reveal = useCallback(() => {
		clearTimeout(timer.current)
		// Once the keyboard and the bar have made the list shorter.
		timer.current = setTimeout(() => {
			const field = TextInput.State.currentlyFocusedInput()
			const list = scroller.current?.getNativeScrollRef()

			if (!field || !list) return

			list.measureInWindow((_listX, top, _listWidth, height) =>
				field.measureInWindow((_x, fieldTop, _width, fieldHeight) => {
					const over = fieldTop + fieldHeight + margin - (top + height)
					const by = over > 0 ? over : Math.min(0, fieldTop - margin - top)

					if (by) scroller.current?.scrollTo({ y: offset.current + by })
				}),
			)
		}, 80)
	}, [scroller])

	useEffect(() => {
		if (!on) return

		const shown = Keyboard.addListener('keyboardDidShow', reveal)

		return () => {
			clearTimeout(timer.current)
			shown.remove()
		}
	}, [reveal, on])

	return {
		reveal,
		onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
			offset.current = nativeEvent.contentOffset.y
		},
	}
}

const margin = 16
