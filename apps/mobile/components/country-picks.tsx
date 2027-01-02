import type { PartCount } from '@cocochef/shared/assistant/meal-parts'
import { cuisineAreas } from '@cocochef/shared/discover/areas'
import { countriesShown, type Craving } from '@cocochef/shared/discover/ideas'
import { Image } from 'expo-image'
import { PlusIcon } from 'phosphor-react-native'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { ChoiceChip } from '~/components/choice-chips'
import { flagOf } from '~/components/marks'
import { Sheet } from '~/components/sheet'
import { Button, Text } from '~/components/ui'
import { photoUrl } from '~/lib/server'
import { color } from '~/lib/theme'

// The countries whose food there is most of, each by the look of it, one picked
// at a time; and the rest, and whole areas, behind a dashed one, as with food to
// use up.
export function CountryPicks({
	cravings,
	cuisines,
	picked,
	pickedPhoto,
	onPick,
}: {
	cravings: readonly Craving[]
	cuisines: readonly PartCount[]
	// A country, or an area of them.
	picked: string | undefined
	// One of its dishes.
	pickedPhoto: string | null | undefined
	onPick: (country: string) => void
}) {
	const [choosing, setChoosing] = useState(false)

	const countries = countriesShown({
		cravings,
		cuisines,
		picked,
		pickedPhoto,
		// One line, with the way to the rest at its end.
		room: 3,
	})

	return (
		<View accessibilityLabel="countries" className="flex-row">
			{countries.map(({ part, photo }) => {
				const on = part.name === picked

				return (
					<Pressable
						key={part.name}
						accessibilityRole="button"
						accessibilityLabel={part.name}
						accessibilityState={{ selected: on }}
						onPress={() => onPick(part.name)}
						className={twMerge(
							'w-1/4 items-center gap-1.5 rounded-xl border-2 border-transparent p-1 active:opacity-60',
							on && 'border-kitchen-basil bg-kitchen-basil/20',
						)}
					>
						<View className="bg-muted aspect-6/5 w-full overflow-hidden rounded-md">
							{photo ? (
								<Image
									source={photoUrl(photo, 400)}
									style={{ flex: 1 }}
									contentFit="cover"
									accessible={false}
								/>
							) : null}
						</View>
						<Text numberOfLines={1} className="text-xs font-semibold">
							{part.flag ? `${flagOf(part.flag)} ` : ''}
							{part.name}
						</Text>
					</Pressable>
				)
			})}
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="more countries"
				onPress={() => setChoosing(true)}
				className="w-1/4 items-center gap-1.5 p-1.5 active:opacity-60"
			>
				<View className="border-foreground/40 aspect-6/5 w-full items-center justify-center rounded-md border border-dashed">
					<PlusIcon size={18} weight="bold" color={color.ink} />
				</View>
				<Text className="text-xs font-semibold">more</Text>
			</Pressable>
			{choosing ? (
				<CountryPicker
					cuisines={cuisines}
					picked={picked}
					onClose={() => setChoosing(false)}
					onPick={(name) => {
						setChoosing(false)
						onPick(name)
					}}
				/>
			) : null}
		</View>
	)
}

// The world by area, each to pick whole or by a country: those with the most
// recipes, and the rest behind "more".
function CountryPicker({
	cuisines,
	picked,
	onClose,
	onPick,
}: {
	cuisines: readonly PartCount[]
	picked: string | undefined
	onClose: () => void
	// An area's name, or a country's.
	onPick: (cuisine: string) => void
}) {
	// The areas showing every country.
	const [whole, setWhole] = useState<readonly string[]>([])

	return (
		<Sheet title="pick a country" onClose={onClose}>
			{cuisineAreas(cuisines).map(({ name, countries, more }) => {
				const all = whole.includes(name)

				return (
					<View key={name} className="gap-2">
						<Text accessibilityRole="header" className="font-semibold">
							{name}
						</Text>
						<View className="flex-row flex-wrap gap-2">
							<ChoiceChip
								on={name === picked}
								label={`all ${name}`}
								onPress={() => onPick(name)}
							>
								all
							</ChoiceChip>
							{[...countries, ...(all ? more : [])].map((country) => (
								<ChoiceChip
									key={country.name}
									on={country.name === picked}
									label={country.name}
									onPress={() => onPick(country.name)}
								>
									{`${country.flag ? `${flagOf(country.flag)} ` : ''}${country.name}`}
								</ChoiceChip>
							))}
							{more.length && !all ? (
								<Button
									quiet
									small
									icon={PlusIcon}
									label={`more ${name}`}
									className="min-h-10 border-transparent"
									onPress={() => setWhole([...whole, name])}
								>
									{`${more.length} more`}
								</Button>
							) : null}
						</View>
					</View>
				)
			})}
		</Sheet>
	)
}
