import { useEffect, useRef } from 'react'
import type {
	LayoutChangeEvent,
	NativeScrollEvent,
	NativeSyntheticEvent,
} from 'react-native'

// How far off its end a list asks for more.
const ahead = 600

// The props of a list that goes on: near its end, it asks for more. A list's own
// onEndReached asks once for each height it has, so it stops for good when what
// comes back adds no row. `holds` is what the list shows, asked about again
// whenever it changes.
export function useMoreAsScrolled(
	onMore: (() => void) | undefined,
	holds: string,
) {
	const at = useRef({ top: 0, seen: 0, height: 0 })
	const more = useRef(onMore)

	const ask = () => {
		const { top, seen, height } = at.current

		if (seen && height && height - top - seen < ahead) more.current?.()
	}

	useEffect(() => {
		more.current = onMore
	})

	useEffect(() => ask(), [holds])

	return {
		scrollEventThrottle: 100,
		onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
			at.current = {
				top: nativeEvent.contentOffset.y,
				seen: nativeEvent.layoutMeasurement.height,
				height: nativeEvent.contentSize.height,
			}
			ask()
		},
		onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
			at.current.seen = nativeEvent.layout.height
		},
		onContentSizeChange: (_width: number, height: number) => {
			at.current.height = height
			ask()
		},
	}
}
