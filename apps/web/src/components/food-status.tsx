import { Menu } from '@base-ui/react/menu'
import { CheckIcon, ShoppingCartIcon } from '@phosphor-icons/react'

import { cn } from '@/lib/utils/ui'

const looks = {
	have: { label: 'have', icon: CheckIcon, tone: 'text-kitchen-basil' },
	// Salt and the like, which most kitchens have: the cook hasn't said.
	staple: { label: 'staple', icon: undefined, tone: 'text-muted-foreground' },
	listed: { label: 'on list', icon: ShoppingCartIcon, tone: 'bg-muted' },
	need: { label: 'need', icon: undefined, tone: 'bg-kitchen-tomato/15' },
	skipped: {
		label: 'skipped',
		icon: undefined,
		tone: 'text-muted-foreground',
	},
}

export type FoodStanding = keyof typeof looks

const choices = [
	{ value: 'have', label: 'i have it' },
	{ value: 'need', label: "i don't have it" },
]

// Whether a recipe's food is here, said in a word before it's cooked, and a menu
// to put it right. It isn't a tick, which is for food in a cart or a bowl.
export function FoodStatus({
	name,
	standing,
	onMark,
}: {
	name: string
	standing: FoodStanding
	onMark: (have: boolean) => void
}) {
	const { label, icon: Icon, tone } = looks[standing]

	return (
		<Menu.Root>
			<Menu.Trigger
				aria-label={`${name}: ${label}`}
				// Its tap reaches past the chip, to a full finger's height.
				className="relative -mr-1 shrink-0 before:absolute before:-inset-x-1 before:-inset-y-2"
			>
				<span
					className={cn(
						'inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-sm font-semibold whitespace-nowrap',
						tone,
					)}
				>
					{Icon ? <Icon size={15} weight="bold" aria-hidden /> : null}
					{label}
				</span>
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner className="z-50" align="end" sideOffset={6}>
					<Menu.Popup className="floating bg-background flex w-48 flex-col overflow-hidden py-1 outline-none">
						<Menu.RadioGroup
							// Nothing is picked for a food the cook hasn't said.
							value={
								standing === 'staple'
									? null
									: standing === 'have'
										? 'have'
										: 'need'
							}
							onValueChange={(value) => onMark(value === 'have')}
						>
							{choices.map((choice) => (
								<Menu.RadioItem
									key={choice.value}
									value={choice.value}
									closeOnClick
									className="data-highlighted:bg-kitchen-yolk/40 flex min-h-11 w-full cursor-default items-center gap-2.5 px-3 text-sm font-semibold outline-none select-none"
								>
									<span className="flex-1">{choice.label}</span>
									<Menu.RadioItemIndicator>
										<CheckIcon size={16} weight="bold" aria-hidden />
									</Menu.RadioItemIndicator>
								</Menu.RadioItem>
							))}
						</Menu.RadioGroup>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	)
}
