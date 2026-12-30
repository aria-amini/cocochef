import { lineCompletion } from '@cocochef/shared/recipes/line-completion'
import { PlusIcon } from '@phosphor-icons/react'
import { useState } from 'react'

import { IngredientCombobox } from '@/components/ingredient-combobox'
import { Button } from '@/components/ui/button'

// A box to put a food in by its name.
export function AddFoodField({
	label,
	placeholder,
	onAdd,
}: {
	label: string
	placeholder: string
	onAdd: (text: string) => void
}) {
	const [text, setText] = useState('')

	const submit = () => {
		const trimmed = text.trim()

		if (!trimmed) return
		onAdd(trimmed)
		setText('')
	}

	return (
		<div className="border-input bg-background focus-within:border-foreground/40 relative flex min-h-12 items-center gap-2 rounded-md border pr-1.5 pl-3 transition-colors">
			<PlusIcon
				size={16}
				weight="bold"
				aria-hidden
				className="text-muted-foreground shrink-0"
			/>
			<div className="min-w-0 flex-1">
				<IngredientCombobox
					bare
					required={false}
					name="food"
					label={label}
					placeholder={placeholder}
					maxLength={200}
					completion={lineCompletion}
					value={text}
					onChange={setText}
					inputClassName="px-0 font-normal"
					onKeyDown={(event) => {
						if (event.key !== 'Enter') return
						event.preventDefault()
						submit()
					}}
				/>
			</div>
			{text.trim() ? (
				<Button
					size="sm"
					onPointerDown={(event) => event.preventDefault()}
					onClick={submit}
				>
					add
				</Button>
			) : null}
		</div>
	)
}
