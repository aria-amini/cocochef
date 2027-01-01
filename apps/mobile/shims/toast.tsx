import { useEffect, useSyncExternalStore } from 'react'
import { AccessibilityInfo, Pressable, View } from 'react-native'
import Animated, {
	FadeInDown,
	FadeOutDown,
	ReduceMotion,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Text } from '~/components/ui'
import { readToken } from '~/lib/token'

// Stands in for `sonner`, for code shared with the website: the same call
// says the same thing, over the tab bar. One shows at a time, the latest.
type Action = { label: string; onClick: () => void }

type Options = {
	id?: string | number
	duration?: number
	action?: Action
	cancel?: Action
}

type Shown = Options & { key: number; message: string }

let shown: Shown | undefined
let count = 0

const listeners = new Set<() => void>()

function show(next: Shown | undefined) {
	shown = next
	listeners.forEach((listener) => listener())
}

function say(message: string, options: Options = {}) {
	// Signed out, there is nobody left to tell.
	if (!readToken()) return
	show({ ...options, key: ++count, message })
	AccessibilityInfo.announceForAccessibility(message)
}

// What was said to one cook, and its undo, is not the next one's.
export const clearToast = () => show(undefined)

// One by its id, or whatever shows.
function dismiss(id?: string | number) {
	if (id === undefined || shown?.id === id) show(undefined)
}

export const toast = Object.assign(say, { error: say, success: say, dismiss })

const subscribe = (listener: () => void) => {
	listeners.add(listener)

	return () => {
		listeners.delete(listener)
	}
}

export function Toaster() {
	const { bottom } = useSafeAreaInsets()
	const now = useSyncExternalStore(subscribe, () => shown)

	useEffect(() => {
		if (!now) return
		const timer = setTimeout(
			() => show(undefined),
			now.duration ?? (now.action ? 8000 : 4000),
		)

		return () => clearTimeout(timer)
	}, [now])

	if (!now) return null

	const button = (action: Action) => (
		<Pressable
			key={action.label}
			accessibilityRole="button"
			hitSlop={8}
			className="min-h-11 justify-center px-2"
			onPress={() => {
				show(undefined)
				action.onClick()
			}}
		>
			<Text className="text-primary-foreground text-sm font-bold underline">
				{action.label}
			</Text>
		</Pressable>
	)

	return (
		<View
			pointerEvents="box-none"
			className="absolute inset-x-4"
			style={{ bottom: bottom + 60 }}
		>
			<Animated.View
				key={now.key}
				entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)}
				exiting={FadeOutDown.duration(150).reduceMotion(ReduceMotion.System)}
			>
				<View className="bg-primary min-h-13 flex-row items-center gap-2 rounded-xl px-4 py-1">
					<Text className="text-primary-foreground flex-1 text-sm font-semibold">
						{now.message}
					</Text>
					{now.cancel ? button(now.cancel) : null}
					{now.action ? button(now.action) : null}
				</View>
			</Animated.View>
		</View>
	)
}
