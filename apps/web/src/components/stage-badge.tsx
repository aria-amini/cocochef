import type { Stage } from '@cocochef/shared/cooking/stage'
import {
	CheckIcon,
	CookingPotIcon,
	ShoppingCartIcon,
} from '@phosphor-icons/react'

import { cn } from '@/lib/utils/ui'

const looks = {
	buy: { icon: ShoppingCartIcon, tone: 'bg-kitchen-yolk' },
	ready: { icon: CheckIcon, tone: 'bg-kitchen-basil/20' },
	cooking: { icon: CookingPotIcon, tone: 'bg-kitchen-tomato/15' },
}

// How far along a recipe is, the same wherever it shows.
export function StageBadge({ stage }: { stage: Pick<Stage, 'at' | 'label'> }) {
	const { icon: Icon, tone } = looks[stage.at]

	return (
		<span
			className={cn(
				'inline-flex min-h-7 w-fit shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold',
				tone,
			)}
		>
			<Icon size={15} weight="bold" aria-hidden />
			{stage.label}
		</span>
	)
}
