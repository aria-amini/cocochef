import { proteinGroupOf } from '@cocochef/shared/assistant/meal-parts'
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
