import { CheckIcon, ShoppingCartIcon } from 'phosphor-react-native'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { showMenu } from '~/components/menu'
import { Text } from '~/components/ui'
import { color } from '~/lib/theme'

const looks = {
	have: { label: 'have', tone: '' },
	// Salt and the like, which most kitchens have: the cook hasn't said.
	staple: { label: 'staple', tone: '' },
	listed: { label: 'on list', tone: 'bg-muted' },
	need: { label: 'need', tone: 'bg-kitchen-tomato/15' },
	skipped: { label: 'skipped', tone: '' },
}

export type FoodStanding = keyof typeof looks

// Whether a recipe's food is here, said in a word before it's cooked, and a menu
// to put it right, as on the website.
export function FoodStatus({
	name,
	standing,
	onMark,
}: {
	name: string
	standing: FoodStanding
	onMark: (have: boolean) => void
}) {
	const { label, tone } = looks[standing]

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${name}: ${label}`}
			hitSlop={10}
			onPress={() =>
				showMenu([
					{ label: 'i have it', onPress: () => onMark(true) },
					{ label: "i don't have it", onPress: () => onMark(false) },
				])
			}
			className="active:opacity-60"
		>
			<View
				className={twMerge(
					'min-h-7 flex-row items-center gap-1 rounded-full px-2.5',
					tone,
				)}
			>
				{standing === 'have' ? (
					<CheckIcon size={15} weight="bold" color={color.basil} />
				) : standing === 'listed' ? (
					<ShoppingCartIcon size={15} weight="bold" color={color.ink} />
				) : null}
				<Text
					className={twMerge(
						'text-sm font-semibold',
						standing === 'have' && 'text-kitchen-basil',
						(standing === 'staple' || standing === 'skipped') &&
							'text-muted-foreground',
					)}
				>
					{label}
				</Text>
			</View>
		</Pressable>
	)
}
