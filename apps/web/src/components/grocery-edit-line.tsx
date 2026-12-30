import { stepShopping } from '@cocochef/shared/groceries/amounts'
import type { GroceryItem } from '@cocochef/shared/groceries/use-grocery-list'
import { amountOf, withAmount } from '@cocochef/shared/recipes/ingredient-line'
import { MinusIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { useRef, useState } from 'react'

import { GroceryTick } from '@/components/grocery-line'
import { cn } from '@/lib/utils/ui'

// An item being changed, where it stood: its name to retype, its amount on a
// stepper whose label opens the units, and, with no swipe to take it off by, a
// cross. It is kept, and closes, as
// the cook goes on to something else.
export function EditLine({
	item,
	checked,
	small = false,
	onChange,
	onUnits,
	onCheck,
	onRemove,
	onDone,
}: {
	item: Pick<GroceryItem, 'id' | 'text' | 'brand'>
	checked: boolean
	// On home, not on a page of its own.
	small?: boolean
	onChange: (text: string) => void
	// Without it, the amount only steps.
	onUnits?: () => void
	onCheck: (checked: boolean) => void
	// Where the row has no way of its own to take it off.
	onRemove?: () => void
	onDone: () => void
}) {
	const amount = amountOf(item.text)
	const name = amount ? amount.rest : item.text
	const [draft, setDraft] = useState(name)
	// A rename made elsewhere (the sheet) starts the draft over; stepping the
	// amount leaves the name, and the row's focus, alone.
	const [seenName, setSeenName] = useState(name)

	if (name !== seenName) {
		setSeenName(name)
		setDraft(name)
	}

	// Escape cancels the edit; the blur it causes must not save it.
	const cancelled = useRef(false)

	// The name as typed, kept with the amount it had.
	function commit() {
		if (cancelled.current) {
			cancelled.current = false

			return
		}

		const next = draft.trim()

		if (!next || next === name) {
			setDraft(name)

			return
		}

		onChange(amount ? withAmount(amount.quantity, amount.unit, next) : next)
	}

	const said = amount
		? withAmount(amount.quantity, amount.unit, '').trim()
		: '–'

	const step =
		'grid size-9 shrink-0 place-items-center rounded-md transition-colors hover:bg-muted/60 disabled:opacity-40'

	return (
		// It only hears the focus leave; nothing here is done to the group itself.
		// oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
		<fieldset
			aria-label={`editing ${item.text}`}
			className="min-w-0"
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) onDone()
			}}
		>
			{/* A fieldset doesn't center what's in it by its least height. */}
			<div className={cn('flex items-center', small ? 'min-h-13' : 'min-h-17')}>
				{/* Its box is what's pressed; the label only holds on to the focus. */}
				{/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
				<label
					htmlFor={`tick-${item.id}`}
					onMouseDown={keepTyping}
					className="flex shrink-0 cursor-pointer items-center"
				>
					<GroceryTick
						id={`tick-${item.id}`}
						item={item}
						checked={checked}
						small={small}
						onCheck={onCheck}
					/>
				</label>
				{/* A long name needs a phone's whole width, so the amount goes under it. */}
				<div
					className={cn(
						'flex min-w-0 flex-1 flex-col items-start py-2 md:flex-row md:items-center md:gap-2 md:py-0',
						small ? 'ml-3' : 'ml-4',
					)}
				>
					<input
						// The tap that opened it asked to type.
						ref={focusAtEnd}
						aria-label={`name of ${item.text}`}
						value={draft}
						maxLength={200}
						enterKeyHint="done"
						onChange={(event) => setDraft(event.target.value)}
						onBlur={commit}
						onKeyDown={(event) => {
							if (event.key === 'Enter') event.currentTarget.blur()

							if (event.key === 'Escape') {
								cancelled.current = true
								event.currentTarget.blur()
							}
						}}
						className={cn(
							'w-full min-w-0 bg-transparent py-2 leading-tight font-semibold outline-none md:flex-1',
							// A phone zooms in on smaller type.
							small ? 'text-base' : 'text-xl',
						)}
					/>
					<div className="border-input flex shrink-0 items-center rounded-md border">
						<button
							type="button"
							onMouseDown={keepTyping}
							aria-label={`less ${name}`}
							disabled={!amount}
							onClick={() => onChange(stepShopping(item.text, -1))}
							className={step}
						>
							<MinusIcon size={14} weight="bold" aria-hidden />
						</button>
						{onUnits ? (
							<button
								type="button"
								onMouseDown={keepTyping}
								aria-label={`amount of ${name}, change units`}
								aria-haspopup="dialog"
								onClick={onUnits}
								className="hover:bg-muted/60 min-w-8 px-1 text-sm font-bold tabular-nums transition-colors"
							>
								{said}
							</button>
						) : (
							<output
								aria-label={`amount of ${name}`}
								className="min-w-8 px-1 text-center text-sm font-bold tabular-nums"
							>
								{said}
							</output>
						)}
						<button
							type="button"
							onMouseDown={keepTyping}
							aria-label={`more ${name}`}
							onClick={() => onChange(stepShopping(item.text, 1))}
							className={step}
						>
							<PlusIcon size={14} weight="bold" aria-hidden />
						</button>
					</div>
				</div>
				{onRemove ? (
					<button
						type="button"
						aria-label={`remove ${item.text}`}
						onMouseDown={keepTyping}
						onClick={onRemove}
						className="text-muted-foreground hover:text-foreground hover:bg-muted/60 hidden size-10 shrink-0 place-items-center rounded-md transition-colors md:grid"
					>
						<XIcon size={16} weight="bold" aria-hidden />
					</button>
				) : null}
			</div>
		</fieldset>
	)
}

// The row's own buttons leave the name in focus, and the keyboard up.
const keepTyping = (event: React.MouseEvent) => event.preventDefault()

function focusAtEnd(input: HTMLInputElement | null) {
	input?.focus()
	input?.setSelectionRange(input.value.length, input.value.length)
}
