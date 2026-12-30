import type { Icon } from '@phosphor-icons/react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

// One of a few to show, picked from a line of chips.
export function ChoiceChips<Choice extends string>({
	label,
	choices,
	picked,
	onPick,
	className,
}: {
	label: string
	// Each with the words on its chip, when they aren't its name.
	choices: readonly { name: Choice; words?: string; icon?: Icon }[]
	picked: Choice
	onPick: (choice: Choice) => void
	className?: string
}) {
	return (
		<fieldset
			aria-label={label}
			className={cn('mb-1 flex flex-wrap gap-2', className)}
		>
			{choices.map(({ name, words, icon: Mark }) => (
				<Button
					key={name}
					size="sm"
					docked
					variant={name === picked ? 'default' : 'secondary'}
					aria-pressed={name === picked}
					onClick={() => onPick(name)}
				>
					{Mark ? (
						// Words alone on a phone, so the chips keep to one line.
						<Mark weight="fill" aria-hidden className="max-sm:hidden" />
					) : null}
					{words ?? name}
				</Button>
			))}
		</fieldset>
	)
}
