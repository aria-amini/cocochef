import { shoppingUnitsFor } from '@cocochef/shared/groceries/amounts'
import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { suggestFoods } from '@cocochef/shared/pantry/suggest'
import { ingredientCategory } from '@cocochef/shared/recipes/ingredient-groups'
import { lineCompletion } from '@cocochef/shared/recipes/line-completion'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'

import { AmountBar } from '~/components/amount-bar'
import { Chip } from '~/components/chip'
import { Sprite } from '~/components/sprite'
import { Button, Field, Text } from '~/components/ui'

// Adding to the list, docked over the keyboard: the food as it's typed, how
// much of it, and foods that finish the word. Return adds it and waits for
// the next; return on nothing puts it away.
export function GroceryComposer({
	onAdd,
	onClose,
}: {
	onAdd: (text: string) => void
	onClose: () => void
}) {
	const [text, setText] = useState('')
	const [note, setNote] = useState('')
	const typed = text.trim()
	const query = lineCompletion.query(text)
	const foods = suggestFoods(query)

	const settled = foods.length === 1 && foods[0] === query.trim().toLowerCase()

	const change = (next: string) => {
		setText(next)
		// What the last item was is old news once the next is typed.
		setNote('')
	}

	const submit = () => {
		if (!typed) {
			onClose()

			return
		}

		onAdd(typed)
		setNote(`added to ${pantryCategoryLabels[ingredientCategory(typed)]}`)
		setText('')
	}

	return (
		<View className="border-border bg-card gap-2 border-t pt-2 pb-2">
			{foods.length && !settled ? (
				<ScrollView
					horizontal
					keyboardShouldPersistTaps="always"
					showsHorizontalScrollIndicator={false}
					contentContainerClassName="gap-2 px-4"
				>
					{foods.map((food) => (
						<Chip
							key={food}
							onPress={() => change(lineCompletion.apply(text, food))}
						>
							{food}
						</Chip>
					))}
				</ScrollView>
			) : null}
			<View className="flex-row items-center gap-3 px-4">
				<Sprite look={typed ? ingredientItemLook(text) : undefined} size={24} />
				<Field
					autoFocus
					accessibilityLabel="add an item"
					placeholder="add an item"
					value={text}
					onChangeText={change}
					onSubmitEditing={submit}
					onBlur={() => {
						if (typed) onAdd(typed)
						onClose()
					}}
					submitBehavior="submit"
					returnKeyType={typed ? 'next' : 'done'}
					autoCapitalize="none"
					maxLength={200}
					className="flex-1"
				/>
				{typed ? (
					<Button small onPress={submit}>
						add
					</Button>
				) : null}
			</View>
			{typed ? (
				<AmountBar
					line={text}
					onChange={change}
					units={shoppingUnitsFor(text)}
				/>
			) : null}
			{note ? (
				<Text
					accessibilityLiveRegion="polite"
					className="text-muted-foreground px-4 text-xs font-semibold"
				>
					{note}
				</Text>
			) : null}
		</View>
	)
}
