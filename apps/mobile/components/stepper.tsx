import { stepShopping } from '@cocochef/shared/groceries/amounts'
import {
	amountShown,
	withAmountSaid,
} from '@cocochef/shared/recipes/use-recipe-shop'
import { MinusIcon, PlusIcon, TrashIcon } from 'phosphor-react-native'
import { View } from 'react-native'

import { IconButton, Text } from '~/components/ui'

// How much of a food is on the list, on a yolk pill to change in store
// steps: less, the amount, more; at the least, a bin takes it off.
export function ListStepper({
	name,
	text,
	disabled = false,
	onStep,
	onTakeOff,
}: {
	name: string
	text: string
	disabled?: boolean
	onStep: (by: 1 | -1) => void
	onTakeOff: () => void
}) {
	const said = withAmountSaid(text)
	const least = stepShopping(said, -1) === said

	return (
		<View className="bg-kitchen-yolk/40 flex-row items-center rounded-md">
			<IconButton
				icon={least ? TrashIcon : MinusIcon}
				size={15}
				label={least ? `take ${name} off your list` : `less ${name}`}
				disabled={disabled}
				onPress={() => (least ? onTakeOff() : onStep(-1))}
			/>
			<Text
				accessibilityLiveRegion="polite"
				className="min-w-14 text-center text-sm font-bold tabular-nums"
			>
				{amountShown(text)}
			</Text>
			<IconButton
				icon={PlusIcon}
				size={15}
				label={`more ${name}`}
				disabled={disabled}
				onPress={() => onStep(1)}
			/>
		</View>
	)
}
