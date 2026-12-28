import { useEffect, useRef, useState } from 'react'

import { importRecipe } from '@/lib/import/server'

type Imported = { id: string; title: string }

// Imports a recipe by link and reports success to `onImported`; `keep` also
// puts it on the shelf. One import runs at a time; a failure leaves the message
// in `error`.
export function useRecipeImport(
	onImported: (recipe: Imported) => void | Promise<void>,
) {
	const [saving, setSaving] = useState<string>()
	const [error, setError] = useState<string>()
	const active = useRef(true)

	useEffect(() => {
		active.current = true

		return () => {
			active.current = false
		}
	}, [])

	async function save(target: string, { keep = false } = {}) {
		if (saving) return
		setSaving(target)
		setError(undefined)

		try {
			const recipe = await importRecipe({ data: { url: target, keep } })

			if (active.current) await onImported(recipe)
		} catch (cause) {
			if (!active.current) return
			setError(
				cause instanceof Error
					? cause.message
					: "couldn't save that — try again",
			)
			setSaving(undefined)
		}
	}

	return { saving, error, save, clearError: () => setError(undefined) }
}
