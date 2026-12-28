import {
	each,
	setShoppingUnit,
	stepShopping,
} from '@cocochef/shared/groceries/amounts'
import {
	amountOf,
	amountUnits,
	formatQuantity,
	setAmountUnit,
	stepAmount,
} from '@cocochef/shared/recipes/ingredient-line'
import { MinusIcon, PlusIcon } from 'phosphor-react-native'
import { ScrollView, View } from 'react-native'

import { Chip } from '~/components/chip'
import { IconButton, Text } from '~/components/ui'

// Quick changes to a line's amount: a step up or down, and the unit, as a
// recipe measures it, or as a shop sells it when given its units. Each tap rewrites the line, so typing still works as before.
export function AmountBar({
	line,
	onChange,
	units,
}: {
	line: string
	onChange: (line: string) => void
	// A shop's, for the grocery list.
	units?: readonly string[]
}) {
	const amount = amountOf(line)
	const step = units ? stepShopping : stepAmount
	const relabel = units ? setShoppingUnit : setAmountUnit

	return (
		<ScrollView
			horizontal
			keyboardShouldPersistTaps="always"
			showsHorizontalScrollIndicator={false}
			contentContainerClassName="items-center gap-2 px-4"
		>
			<View className="border-input flex-row items-center rounded-md border">
				<IconButton
					icon={MinusIcon}
					size={15}
					label="less"
					disabled={!amount}
					onPress={() => onChange(step(line, -1))}
				/>
				<Text className="min-w-9 text-center text-sm font-bold tabular-nums">
					{amount ? formatQuantity(amount.quantity) : ''}
				</Text>
				<IconButton
					icon={PlusIcon}
					size={15}
					label="more"
					onPress={() => onChange(step(line, 1))}
				/>
			</View>
			{(units ?? amountUnits).map((unit) => (
				<Chip
					key={unit}
					on={unit === each ? !!amount && !amount.unit : amount?.unit === unit}
					onPress={() => onChange(relabel(line, unit))}
				>
					{unit}
				</Chip>
			))}
		</ScrollView>
	)
}
