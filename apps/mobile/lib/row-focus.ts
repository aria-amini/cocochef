import type { Caret } from '@cocochef/shared/recipes/ingredient-rows'
import { useCallback, useLayoutEffect, useRef, type Ref } from 'react'
import type { TextInputInstance } from 'react-native'

// Moves the caret between a list's rows. A row just added is drawn a moment
// after it is asked for, so the caret waits for its field to be there.
export function useRowFocus() {
	const fields = useRef(new Map<string, TextInputInstance>())
	const next = useRef<Caret>(undefined)

	const settle = useCallback(() => {
		const caret = next.current
		const field = caret && fields.current.get(caret.id)

		if (!caret || !field) return
		next.current = undefined
		field.focus()
		field.setSelection(caret.at, caret.at)
	}, [])

	// After every change, for a row that was there already.
	useLayoutEffect(settle)

	return {
		// Where the caret goes once the change being made is on screen.
		moveTo: (caret: Caret) => {
			next.current = caret
		},
		isNext: (id: string) => next.current?.id === id,
		focus: (id: string) => fields.current.get(id)?.focus(),
		field:
			(id: string): Ref<TextInputInstance> =>
			(node) => {
				if (node) {
					fields.current.set(id, node)
					settle()
				} else fields.current.delete(id)
			},
	}
}
