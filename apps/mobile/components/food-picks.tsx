import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import {
	type KitchenFood,
	useFoodPicks,
} from '@cocochef/shared/pantry/use-food-picks'
import {
	CheckIcon,
	MinusIcon,
	PlusIcon,
	TimerIcon,
} from 'phosphor-react-native'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { FoodPicture } from '~/components/food-picture'
import { Button, Field, Text } from '~/components/ui'
import { color } from '~/lib/theme'

// How many show before the rest are asked for.
const shownFirst = 3

const face = 'w-1/4 items-center gap-1 px-0.5 py-2'

// The food at home to cook with, as many as the cook wants at once: what won't
// keep first, and the rest a tap away.
export function FoodPicks({
	foods,
	picked,
	most,
	onPick,
	onAdd,
}: {
	foods: readonly KitchenFood[]
	picked: readonly string[]
	most: number
	onPick: (food: string) => void
	// Food at home that the kitchen doesn't know of yet.
	onAdd: (text: string) => void
}) {
	const { all, daysOf, open, toggle } = useFoodPicks(foods, picked)

	return (
		<View className="gap-3">
			<View accessibilityLabel="food to use up" className="flex-row flex-wrap">
				{(open ? all : all.slice(0, shownFirst)).map((food) => {
					const on = picked.includes(food.name)
					const off = !on && picked.length >= most
					const days = daysOf(food)

					return (
						<Pressable
							key={food.id}
							accessibilityRole="button"
							accessibilityLabel={days ? `${food.name}, ${days}` : food.name}
							accessibilityState={{ selected: on, disabled: off }}
							disabled={off}
							onPress={() => onPick(food.name)}
							className={twMerge(
								face,
								'rounded-xl border-2 border-transparent active:opacity-60',
								on && 'border-kitchen-basil bg-kitchen-basil/20',
								off && 'opacity-45',
							)}
						>
							<FoodPicture
								food={food.name}
								brand={food.brand}
								look={resolveSpriteLook(food.name, food.spriteKey)}
								size={56}
							/>
							{days ? <Days soon={food.daysLeft <= 1}>{days}</Days> : null}
							<Text
								numberOfLines={2}
								className="text-center text-sm leading-tight"
							>
								{food.name}
							</Text>
							{on ? (
								<View className="bg-kitchen-basil absolute -top-2 -right-1 size-5 items-center justify-center rounded-full">
									<CheckIcon size={12} weight="bold" color={color.background} />
								</View>
							) : null}
						</Pressable>
					)
				})}
				{foods.length ? (
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ expanded: open }}
						onPress={toggle}
						className={`${face} active:opacity-60`}
					>
						<View className="border-foreground/40 size-14 items-center justify-center rounded-xl border border-dashed">
							{open ? (
								<MinusIcon size={18} weight="bold" color={color.ink} />
							) : (
								<PlusIcon size={18} weight="bold" color={color.ink} />
							)}
						</View>
						<Text className="text-center text-sm leading-tight">
							{open
								? 'show less'
								: all.length > shownFirst
									? 'more food'
									: 'add food'}
						</Text>
					</Pressable>
				) : null}
			</View>
			{open ? <AddFood onAdd={onAdd} /> : null}
		</View>
	)
}

// How long a food has left, on its picture so every name starts on one line.
// Paper is under its tint, so the picture doesn't show through.
const Days = ({ children, soon }: { children: string; soon: boolean }) => (
	<View className="bg-background -mt-3 overflow-hidden rounded-full">
		<View
			className={twMerge(
				'flex-row items-center gap-1 px-1.5 py-0.5',
				soon ? 'bg-kitchen-tomato/25' : 'bg-kitchen-yolk/45',
			)}
		>
			<TimerIcon size={11} weight="bold" color={color.ink} />
			<Text className="text-xs font-bold">{children}</Text>
		</View>
	</View>
)

// A box to put a food in by its name.
function AddFood({ onAdd }: { onAdd: (text: string) => void }) {
	const [text, setText] = useState('')
	const named = text.trim()

	const submit = () => {
		if (!named) return
		onAdd(named)
		setText('')
	}

	return (
		<View className="flex-row items-center gap-2">
			<Field
				accessibilityLabel="add food to use up"
				placeholder="something else…"
				value={text}
				onChangeText={setText}
				onSubmitEditing={submit}
				submitBehavior="submit"
				autoCapitalize="none"
				autoCorrect={false}
				returnKeyType="done"
				maxLength={200}
				className="flex-1"
			/>
			{named ? <Button onPress={submit}>add</Button> : null}
		</View>
	)
}
