import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Text } from '~/components/ui'

const chip = 'min-h-10 flex-row items-center justify-center rounded-md px-3.5'

// A small button in a cloud of them, solid once it's the one picked.
export const ChoiceChip = ({
	children,
	on,
	round = false,
	label,
	onPress,
}: {
	children: string
	on: boolean
	round?: boolean
	// What it picks, when its words leave some of it out.
	label?: string
	onPress: () => void
}) => (
	<Pressable
		accessibilityRole="button"
		accessibilityLabel={label ?? children}
		accessibilityState={{ selected: on }}
		hitSlop={2}
		onPress={onPress}
		className={twMerge(
			chip,
			round && 'rounded-full',
			'active:opacity-60',
			on ? 'bg-primary' : 'bg-secondary',
		)}
	>
		<Text
			className={twMerge(
				'text-sm font-semibold',
				on ? 'text-primary-foreground' : 'text-secondary-foreground',
			)}
		>
			{children}
		</Text>
	</Pressable>
)

// One of a few to show, picked from a line of chips.
export const ChoiceChips = <Choice extends string>({
	label,
	choices,
	picked,
	onPick,
}: {
	label: string
	// Each with the words on its chip, when they aren't its name.
	choices: readonly { name: Choice; words?: string }[]
	picked: Choice
	onPick: (choice: Choice) => void
}) => (
	<View accessibilityLabel={label} className="flex-row flex-wrap gap-2">
		{choices.map(({ name, words }) => (
			<ChoiceChip
				key={name}
				round
				on={name === picked}
				onPress={() => onPick(name)}
			>
				{words ?? name}
			</ChoiceChip>
		))}
	</View>
)
