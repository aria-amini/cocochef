import type { PantryLevel } from '@cocochef/shared/pantry/model'
import type { ListLine } from '@cocochef/shared/pantry/use-kitchen'
import { withAmountSaid } from '@cocochef/shared/recipes/use-recipe-shop'
import { ShoppingCartIcon } from '@phosphor-icons/react'

import { CartStepper } from '@/components/cart-stepper'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

const levels = [
	{ level: 'plenty', label: 'have it', tone: 'bg-kitchen-basil/20' },
	{ level: 'low', label: 'low', tone: 'bg-kitchen-yolk/30' },
	{ level: 'out', label: 'out', tone: 'bg-kitchen-tomato/15' },
] as const

// Whether a kept food is here, and one button to buy it. How much to buy is
// asked only once it's on the list.
export function PantryNeed({
	name,
	level,
	line,
	disabled = false,
	onLevel,
	onAdd,
	onStep,
	onTakeOff,
	children,
}: {
	name: string
	level: PantryLevel
	// The food's line waiting on the grocery list, if there is one.
	line: ListLine | undefined
	disabled?: boolean
	onLevel: (level: PantryLevel) => void
	onAdd: (text: string) => void
	onStep: (line: ListLine, by: 1 | -1) => void
	onTakeOff: (line: ListLine) => void
	// What else says how much is left: a count.
	children?: React.ReactNode
}) {
	return (
		<>
			<fieldset className="border-input grid w-full grid-cols-3 overflow-hidden rounded-md border">
				<legend className="sr-only">how much is left?</legend>
				{levels.map((option) => {
					const on = level === option.level

					return (
						<button
							key={option.level}
							type="button"
							aria-pressed={on}
							disabled={disabled}
							onClick={() => {
								if (!on) onLevel(option.level)
							}}
							className={cn(
								'border-input flex min-h-11 items-center justify-center px-2 text-sm font-semibold transition-colors not-first-of-type:border-l disabled:opacity-60',
								on ? option.tone : 'hover:bg-muted/60',
							)}
						>
							{option.label}
						</button>
					)
				})}
			</fieldset>
			{children}
			{line ? (
				<div className="flex min-h-11 items-center gap-2">
					<ShoppingCartIcon
						size={16}
						weight="bold"
						aria-hidden
						className="text-muted-foreground"
					/>
					<span className="text-muted-foreground flex-1 text-sm font-semibold">
						on your list
					</span>
					<CartStepper
						name={name}
						text={line.text}
						disabled={disabled}
						onStep={(by) => onStep(line, by)}
						onTakeOff={() => onTakeOff(line)}
					/>
				</div>
			) : (
				<Button
					disabled={disabled}
					onClick={() => onAdd(withAmountSaid(name))}
					size="lg"
				>
					<ShoppingCartIcon weight="bold" aria-hidden />
					add to list
				</Button>
			)}
		</>
	)
}
