import {
	type MealTags,
	proteinGroupOf,
} from '@cocochef/shared/assistant/meal-parts'
import { recipeTags } from '@cocochef/shared/recipes/tags'
import {
	BirdIcon,
	BoneIcon,
	CakeIcon,
	CheeseIcon,
	CowIcon,
	EggCrackIcon,
	EggIcon,
	FishIcon,
	ForkKnifeIcon,
	LeafIcon,
	MartiniIcon,
	PiggyBankIcon,
	PlantIcon,
	PopcornIcon,
	ShrimpIcon,
	SnowflakeIcon,
	ThermometerColdIcon,
	ThermometerHotIcon,
	type Icon,
} from 'phosphor-react-native'
import { View } from 'react-native'

import { Text } from '~/components/ui'
import { color } from '~/lib/theme'

// Each kind of food by a mark. Pork has no pig in the set but a piggy bank.
const marks = new Map<string, Icon>([
	['entree', ForkKnifeIcon],
	['breakfast', EggCrackIcon],
	['dessert', CakeIcon],
	['drink', MartiniIcon],
	['snack', PopcornIcon],
	['frozen', SnowflakeIcon],
	['cool', ThermometerColdIcon],
	['warm', ThermometerHotIcon],
	['fish', FishIcon],
	['shrimp', ShrimpIcon],
	['shellfish', ShrimpIcon],
	['beef', CowIcon],
	['chicken', BirdIcon],
	['pork', PiggyBankIcon],
	['vegetarian', LeafIcon],
	['vegan', PlantIcon],
	['egg', EggIcon],
	['dairy', CheeseIcon],
])

// A cut goes by its animal's mark.
export function Mark({ name, size = 16 }: { name: string; size?: number }) {
	const Shape =
		marks.get(name) ?? marks.get(proteinGroupOf(name) ?? '') ?? BoneIcon

	return <Shape size={size} weight="bold" color={color.ink} />
}

// A country's flag from its code: two regional letters, which iOS draws as
// one flag.
export const flagOf = (code: string) =>
	String.fromCodePoint(
		...[...code.toUpperCase()].map((letter) => 0x1f1a5 + letter.charCodeAt(0)),
	)

// A recipe's kind at a glance, as small tags; `brief` keeps the two that say
// the most, for a row in a list.
export function RecipeTags({
	title,
	tags,
	effort,
	brief = false,
}: {
	title: string
	tags: MealTags | null | undefined
	effort: { vegetarian?: boolean; vegan?: boolean } | undefined
	brief?: boolean
}) {
	const shown = recipeTags({
		title,
		tags,
		vegetarian: effort?.vegetarian ?? false,
		vegan: effort?.vegan ?? false,
		withTemperature: !brief,
	}).filter((tag) => !brief || tag.telling)

	if (!shown.length) return null

	return (
		<View className="flex-row flex-wrap gap-1.5">
			{shown.map((tag) => (
				<View
					key={`${tag.kind}:${tag.name}`}
					className="bg-muted flex-row items-center gap-1 rounded-full px-2 py-0.5"
				>
					{tag.kind === 'place' ? (
						tag.flag ? (
							<Text className="text-xs">{flagOf(tag.flag)}</Text>
						) : null
					) : (
						<Mark name={tag.name} size={12} />
					)}
					<Text className="text-xs font-semibold">
						{tag.name.toLowerCase()}
					</Text>
				</View>
			))}
		</View>
	)
}
