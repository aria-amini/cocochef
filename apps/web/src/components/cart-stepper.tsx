import { stepShopping } from '@cocochef/shared/groceries/amounts'
import {
	amountShown,
	withAmountSaid,
} from '@cocochef/shared/recipes/use-recipe-shop'
import { MinusIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'

// How much of a food is in the cart, on a yolk pill to change in store
// steps: less, the amount, more; at the least, a bin takes it out.
export function CartStepper({
	name,
	text,
	disabled = false,
	onStep,
	onTakeOff,
}: {
	name: string
	text: string
	disabled?: boolean
	onStep: (by: 1 | -1) => void
	onTakeOff: () => void
}) {
	const said = withAmountSaid(text)
	const least = stepShopping(said, -1) === said

	return (
		<span className="bg-kitchen-yolk/40 flex min-h-9 shrink-0 items-center rounded-md">
			<button
				type="button"
				aria-label={least ? `take ${name} out of your cart` : `less ${name}`}
				disabled={disabled}
				onClick={() => (least ? onTakeOff() : onStep(-1))}
				className="grid size-9 place-items-center rounded-md disabled:opacity-50"
			>
				{least ? (
					<TrashIcon size={15} weight="bold" aria-hidden />
				) : (
					<MinusIcon size={15} weight="bold" aria-hidden />
				)}
			</button>
			<span
				aria-live="polite"
				className="min-w-16 text-center text-sm font-bold tabular-nums"
			>
				{amountShown(text)}
			</span>
			<button
				type="button"
				aria-label={`more ${name}`}
				disabled={disabled}
				onClick={() => onStep(1)}
				className="grid size-9 place-items-center rounded-md disabled:opacity-50"
			>
				<PlusIcon size={15} weight="bold" aria-hidden />
			</button>
		</span>
	)
}
