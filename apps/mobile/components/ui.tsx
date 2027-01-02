import { CheckIcon, type Icon } from 'phosphor-react-native'
import type { ComponentProps, ReactNode } from 'react'
import {
	ActivityIndicator,
	Pressable,
	Text as NativeText,
	TextInput as NativeTextInput,
	View,
	type TextProps,
} from 'react-native'
import { twMerge } from 'tailwind-merge'

import { fontOf } from '~/lib/fonts'
import { color } from '~/lib/theme'

// Text in the app's ink. React Native text inherits nothing from the view
// around it, so the look is said here.
export function Text({ className, style, ...props }: TextProps) {
	return (
		<NativeText
			{...props}
			style={[fontOf(className), style]}
			className={twMerge('text-foreground text-base', className)}
		/>
	)
}

// Something typed, in the app's font too.
export const TextInput = ({
	className,
	style,
	...props
}: ComponentProps<typeof NativeTextInput>) => (
	<NativeTextInput
		{...props}
		style={[fontOf(className), style]}
		{...(className === undefined ? {} : { className })}
	/>
)

export function Button({
	children,
	onPress,
	icon: Mark,
	busy = false,
	disabled = false,
	quiet = false,
	soft = false,
	danger = false,
	small = false,
	big = false,
	label = children,
	className,
}: {
	children: string
	// What it does, when its words leave some of it out.
	label?: string
	onPress: () => void
	icon?: Icon
	busy?: boolean
	disabled?: boolean
	// Outlined: beside the one solid button a screen has, or in its place.
	quiet?: boolean
	// Tinted: a second choice beside the page's own.
	soft?: boolean
	// Loud, or only tinted when it's quiet too.
	danger?: boolean
	small?: boolean
	// The one thing a page is for.
	big?: boolean
	className?: string
}) {
	const off = busy || disabled
	const ink = soft ? color.eggplant : quiet ? color.ink : color.background

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled: off, busy }}
			disabled={off}
			onPress={onPress}
			hitSlop={small ? 6 : 0}
			className={twMerge(
				'min-h-12 flex-row items-center justify-center gap-2 rounded-md px-4 active:opacity-60 disabled:opacity-50',
				small && 'min-h-9 px-3',
				big && 'min-h-14 px-5',
				soft
					? 'bg-secondary'
					: quiet
						? danger
							? 'bg-kitchen-tomato/20'
							: 'border-input border'
						: danger
							? 'bg-destructive'
							: 'bg-primary',
				className,
			)}
		>
			{busy ? (
				<ActivityIndicator color={ink} />
			) : (
				<>
					{Mark ? (
						<Mark size={big ? 20 : 16} weight="bold" color={ink} />
					) : null}
					<Text
						className={big ? 'text-lg font-semibold' : 'text-sm font-semibold'}
						style={{ color: ink }}
					>
						{children}
					</Text>
				</>
			)}
		</Pressable>
	)
}

// A round-cornered square that is only a picture to press.
export function IconButton({
	icon: Mark,
	label,
	onPress,
	size = 20,
	disabled = false,
	tint = color.ink,
}: {
	icon: Icon
	label: string
	onPress: () => void
	size?: number
	disabled?: boolean
	tint?: string
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			className="size-11 items-center justify-center rounded-md active:opacity-50 disabled:opacity-40"
		>
			<Mark size={size} weight="bold" color={tint} />
		</Pressable>
	)
}

export function Field({
	className,
	...props
}: ComponentProps<typeof TextInput>) {
	return (
		<TextInput
			placeholderTextColor={color.muted}
			{...props}
			className={twMerge(
				'border-input bg-card text-foreground min-h-12 rounded-md border px-3.5 text-base',
				className,
			)}
		/>
	)
}

// The tick the shop and the stove share. The row around it is what a thumb
// presses.
export function Tick({ on }: { on: boolean }) {
	return (
		<View
			className={twMerge(
				'border-foreground/40 size-6 items-center justify-center rounded-full border-2',
				on && 'border-kitchen-basil bg-kitchen-basil/30',
			)}
		>
			{on ? <CheckIcon size={14} weight="bold" color={color.ink} /> : null}
		</View>
	)
}

// What a screen shows in place of its content: loading, broken, or empty.
export function Notice({
	children,
	action,
}: {
	children: ReactNode
	action?: ReactNode
}) {
	return (
		<View className="min-h-56 flex-1 items-center justify-center gap-4 p-8">
			<Text className="text-muted-foreground text-center">{children}</Text>
			{action}
		</View>
	)
}

export const Loading = () => (
	<View className="min-h-56 flex-1 items-center justify-center">
		<ActivityIndicator color={color.muted} accessibilityLabel="loading" />
	</View>
)

export function Broken({ error, retry }: { error: Error; retry: () => void }) {
	return (
		<Notice
			action={
				<Button quiet onPress={retry}>
					try again
				</Button>
			}
		>
			{error.message}
		</Notice>
	)
}
