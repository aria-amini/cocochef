import type { PantryLevel } from '@cocochef/shared/pantry/model'
import {
	needs,
	useNeed,
	type ListLine,
} from '@cocochef/shared/pantry/use-kitchen'
import { amountShown } from '@cocochef/shared/recipes/use-recipe-shop'
import { Minus, Plus, ShoppingCartIcon } from '@phosphor-icons/react'

import { CartStepper } from '@/components/cart-stepper'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

const picked = {
	low: 'bg-kitchen-yolk/30',
	out: 'bg-kitchen-tomato/15',
	extra: 'bg-kitchen-basil/20',
}

// Why a kept food might be bought, and how much of it once it's wanted.
export function PantryNeed({
	name,
	level,
	line,
	disabled = false,
	onLevel,
	onAdd,
	onStep,
	onTakeOff,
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
}) {
	const { need, pick, text, least, step } = useNeed({
		name,
		level,
		line,
		onLevel,
		onAdd,
		onTakeOff,
	})

	return (
		<div className="flex flex-col gap-3">
			<fieldset className="border-input grid w-full grid-cols-3 overflow-hidden rounded-md border">
				<legend className="sr-only">need more?</legend>
				{needs.map((option) => {
					const on = need === option.need

					return (
						<button
							key={option.need}
							type="button"
							aria-pressed={on}
							disabled={disabled}
							onClick={() => pick(option.need)}
							className={cn(
								'border-input flex min-h-11 items-center justify-center px-2 text-sm font-semibold transition-colors not-first:border-l disabled:opacity-60',
								on ? picked[option.need] : 'hover:bg-muted/60',
							)}
						>
							{option.label}
						</button>
					)
				})}
			</fieldset>
			{line ? (
				// On the list: how much, changed right there.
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
			) : need ? (
				// Low or out: how much to get, and onto the list when asked.
				<div className="flex items-center gap-2">
					<div className="border-input flex min-h-11 flex-1 items-center justify-between rounded-md border px-1">
						<button
							type="button"
							aria-label={`less ${name}`}
							disabled={least}
							onClick={() => step(-1)}
							className="grid size-10 place-items-center rounded-full disabled:opacity-30"
						>
							<Minus size={16} weight="bold" aria-hidden />
						</button>
						<span aria-live="polite" className="font-bold tabular-nums">
							{amountShown(text)}
						</span>
						<button
							type="button"
							aria-label={`more ${name}`}
							onClick={() => step(1)}
							className="grid size-10 place-items-center rounded-full"
						>
							<Plus size={16} weight="bold" aria-hidden />
						</button>
					</div>
					<Button disabled={disabled} onClick={() => onAdd(text)} size="lg">
						<ShoppingCartIcon weight="bold" aria-hidden />
						add to list
					</Button>
				</div>
			) : null}
		</div>
	)
}
