import type { Readiness } from '@cocochef/shared/pantry/readiness'
import { View } from 'react-native'
import { twMerge } from 'tailwind-merge'

// Basil for what's home, yolk for what's on the list; the rest is to get.
export function ReadyBar({
	ready,
	className,
}: {
	ready: Readiness
	className?: string
}) {
	const share = (n: number) => `${(n / ready.total) * 100}%` as const

	return (
		<View
			accessible={false}
			className={twMerge(
				'bg-foreground/15 h-1.5 flex-row overflow-hidden rounded-full',
				className,
			)}
		>
			<View className="bg-kitchen-basil" style={{ width: share(ready.home) }} />
			<View
				className="bg-kitchen-yolk"
				style={{ width: share(ready.listed) }}
			/>
		</View>
	)
}
