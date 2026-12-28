import { XIcon } from 'phosphor-react-native'
import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native'
import {
	SafeAreaProvider,
	useSafeAreaInsets,
} from 'react-native-safe-area-context'

import { IconButton, Text } from '~/components/ui'
import { Toaster } from '~/shims/toast'

// One thing up close, on iOS's own sheet: swiped down, or closed by its
// cross. A foot, such as the button that saves, stays in reach under what
// scrolls.
export function Sheet({
	title,
	onClose,
	foot,
	scrolls = true,
	children,
}: {
	title: string
	// Asked, not told: a sheet with changes to lose may stay open.
	onClose: () => void
	foot?: ReactNode
	// False for a list, which scrolls by itself.
	scrolls?: boolean
	children: ReactNode
}) {
	return (
		<Modal
			visible
			animationType="slide"
			presentationStyle="pageSheet"
			onRequestClose={onClose}
		>
			<SafeAreaProvider>
				<KeyboardAvoidingView behavior="padding" className="bg-card flex-1">
					<View className="flex-row items-center justify-between pt-3 pr-2 pl-5">
						<Text
							accessibilityRole="header"
							className="flex-1 text-lg font-bold"
						>
							{title}
						</Text>
						<IconButton icon={XIcon} label="close" onPress={onClose} />
					</View>
					{scrolls ? (
						<ScrollView
							className="flex-1"
							contentContainerClassName="gap-4 px-5 pt-2 pb-8"
							keyboardShouldPersistTaps="handled"
						>
							{children}
						</ScrollView>
					) : (
						<View className="flex-1">{children}</View>
					)}
					{foot ? <Foot>{foot}</Foot> : null}
				</KeyboardAvoidingView>
				{/* iOS draws a sheet over the app, its toasts too. */}
				<Toaster />
			</SafeAreaProvider>
		</Modal>
	)
}

function Foot({ children }: { children: ReactNode }) {
	const { bottom } = useSafeAreaInsets()

	return (
		<View
			className="border-border border-t px-5 pt-3"
			style={{ paddingBottom: Math.max(bottom, 16) }}
		>
			{children}
		</View>
	)
}
