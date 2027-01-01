import { View } from 'react-native'
import { twMerge } from 'tailwind-merge'

// One mark for each step or food, filled as it's done.
export const ProgressPips = ({ done, all }: { done: number; all: number }) => (
	<View accessible={false} className="flex-row gap-1">
		{Array.from({ length: all }, (_, at) => (
			<View
				key={at}
				className={twMerge(
					'h-1.5 flex-1 rounded-full',
					at < done ? 'bg-frame' : 'bg-secondary',
				)}
			/>
		))}
	</View>
)
