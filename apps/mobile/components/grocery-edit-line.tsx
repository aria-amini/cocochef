import { stepShopping } from '@cocochef/shared/groceries/amounts'
import { groceryTextMax } from '@cocochef/shared/groceries/model'
import type { GroceryItem } from '@cocochef/shared/groceries/use-grocery-list'
import { amountOf, withAmount } from '@cocochef/shared/recipes/ingredient-line'
import { MinusIcon, PlusIcon } from 'phosphor-react-native'
import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'

import { IconButton, Text, TextInput } from '~/components/ui'

// An item being changed, where it stood: its name to retype, and its amount on a
// stepper whose label opens the units. It is kept, and closes, as the cook goes
// on to something else.
export function EditLine({
	item,
	onChange,
	onUnits,
	onDone,
}: {
	item: Pick<GroceryItem, 'text'>
	onChange: (text: string) => void
	onUnits: () => void
	onDone: () => void
}) {
	const amount = amountOf(item.text)
	const name = amount ? amount.rest : item.text
	const [draft, setDraft] = useState(name)
	const kept = useRef(name)
	// A rename made elsewhere starts the draft over; stepping the amount leaves it.
	const [seenName, setSeenName] = useState(name)

	if (name !== seenName) {
		setSeenName(name)
		setDraft(name)
	}

	// The name as typed, kept with the amount it had.
	const commit = () => {
		const next = draft.trim()

		if (!next || next === kept.current) return
		kept.current = next
		onChange(amount ? withAmount(amount.quantity, amount.unit, next) : next)
	}

	const step = (by: 1 | -1) => {
		const next = stepShopping(item.text, by)

		if (next.length <= groceryTextMax) onChange(next)
	}

	// Going straight to another row takes this one away without a blur.
	const leave = useRef(commit)

	useEffect(() => {
		leave.current = commit
	})

	useEffect(() => {
		kept.current = name
	}, [name])

	useEffect(() => () => leave.current(), [])

	return (
		<View className="flex-1 items-start gap-1 py-2 pl-4">
			<TextInput
				autoFocus
				accessibilityLabel={`name of ${item.text}`}
				value={draft}
				onChangeText={setDraft}
				onBlur={() => {
					commit()
					onDone()
				}}
				// The amount goes in front of it.
				maxLength={groceryTextMax - (item.text.length - name.length)}
				autoCapitalize="none"
				returnKeyType="done"
				className="text-foreground min-h-11 self-stretch text-xl font-semibold"
			/>
			<View className="border-input flex-row items-center rounded-md border">
				<IconButton
					icon={MinusIcon}
					size={14}
					label={`less ${name}`}
					disabled={!amount}
					onPress={() => step(-1)}
				/>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`amount of ${name}, change units`}
					onPress={() => {
						commit()
						onDone()
						onUnits()
					}}
					className="min-h-11 min-w-9 items-center justify-center px-1 active:opacity-60"
				>
					<Text className="text-sm font-bold tabular-nums">
						{amount ? withAmount(amount.quantity, amount.unit, '').trim() : '–'}
					</Text>
				</Pressable>
				<IconButton
					icon={PlusIcon}
					size={14}
					label={`more ${name}`}
					onPress={() => step(1)}
				/>
			</View>
		</View>
	)
}
