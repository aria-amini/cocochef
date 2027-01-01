import type { Stage } from '@cocochef/shared/cooking/stage'
import {
	CheckIcon,
	CookingPotIcon,
	ShoppingCartIcon,
} from 'phosphor-react-native'
import { View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Text } from '~/components/ui'
import { color } from '~/lib/theme'

const looks = {
	buy: { icon: ShoppingCartIcon, tone: 'bg-muted' },
	ready: { icon: CheckIcon, tone: 'bg-kitchen-basil/20' },
	cooking: { icon: CookingPotIcon, tone: 'bg-kitchen-tomato/15' },
}

// How far along a recipe is, the same wherever it shows.
export function StageBadge({ stage }: { stage: Pick<Stage, 'at' | 'label'> }) {
	const { icon: Mark, tone } = looks[stage.at]

	return (
		<View
			className={twMerge(
				'min-h-7 flex-row items-center gap-1.5 self-start rounded-full px-3',
				tone,
			)}
		>
			<Mark size={15} weight="bold" color={color.ink} />
			<Text className="text-sm font-bold">{stage.label}</Text>
		</View>
	)
}
