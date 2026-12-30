import {
	useDoneCooking,
	type FreshFood,
} from '@cocochef/shared/cooking/use-cook-done'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { CheckIcon } from 'phosphor-react-native'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Sheet } from '~/components/sheet'
import { Sprite } from '~/components/sprite'
import { Button, Text } from '~/components/ui'

// The steps' end: done cooking, while the recipe is in progress.
export function DoneCooking({
	recipeId,
	shop,
	stepsDone,
}: {
	recipeId: string
	shop: RecipeShop
	stepsDone: boolean
}) {
	const done = useDoneCooking(recipeId, shop, stepsDone)

	return (
		<>
			{done.inProgress ? (
				<Button quiet icon={CheckIcon} onPress={done.start} className="mt-4">
					done cooking
				</Button>
			) : null}
			{done.asking ? (
				<AnyLeft
					fresh={done.fresh}
					onClose={done.stopAsking}
					onDone={(usedUp) => void done.finish(usedUp)}
				/>
			) : null}
		</>
	)
}

const answers = [
	{ some: false, label: 'used it' },
	{ some: true, label: 'some left' },
] as const

// Each fresh food, used up or with some left, starting at what the recipe's
// amounts suggest.
export function AnyLeft({
	fresh,
	onClose,
	onDone,
}: {
	fresh: readonly FreshFood[]
	onClose: () => void
	onDone: (usedUp: readonly FreshFood[]) => void
}) {
	const [left, setLeft] = useState<ReadonlySet<string>>(
		() => new Set(fresh.flatMap((food) => (food.some ? [food.id] : []))),
	)

	const answer = (id: string, some: boolean) =>
		setLeft((now) => {
			const next = new Set(now)

			if (some) next.add(id)
			else next.delete(id)

			return next
		})

	return (
		<Sheet
			title="any left?"
			onClose={onClose}
			foot={
				<Button
					onPress={() => onDone(fresh.filter((food) => !left.has(food.id)))}
				>
					done cooking
				</Button>
			}
		>
			{fresh.map((food) => (
				<View key={food.id} className="min-h-13 flex-row items-center gap-3">
					<Sprite look={ingredientItemLook(food.line)} size={24} />
					<Text className="flex-1">{food.name}</Text>
					<View className="border-input flex-row overflow-hidden rounded-md border">
						{answers.map(({ some, label }) => {
							const on = left.has(food.id) === some

							return (
								<Pressable
									key={label}
									accessibilityRole="button"
									accessibilityLabel={`${food.name}: ${label}`}
									accessibilityState={{ selected: on }}
									onPress={() => answer(food.id, some)}
									className={twMerge(
										'border-input min-h-11 justify-center px-3',
										some && 'border-l',
										on && 'bg-kitchen-yolk/30',
									)}
								>
									<Text className="text-sm font-semibold">{label}</Text>
								</Pressable>
							)
						})}
					</View>
				</View>
			))}
		</Sheet>
	)
}
