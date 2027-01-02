import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { exportRecipes, importRecipes } from '@/lib/recipes/server'

import { count } from '../utils/count'

// The largest file the server will read; checked first so a wrong pick fails
// at once instead of after a long upload.
const fileMax = 10_000_000

export function transferFilename(title?: string) {
	const slug = (title ?? '')
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 60)

	return `${slug || 'cocochef-recipes'}.json`
}

// Hands a file over to be kept: a download in a browser, iOS's share sheet on
// the phone, which says whether the cook went through with it.
type Keep = (
	text: string,
	filename: string,
) => Promise<boolean | void> | boolean | void

// One recipe, or all of them, as a file that another cocochef can import,
// notes and all. Says how many are in it, or nothing when it wasn't kept.
export async function exportTo(
	keep: Keep,
	recipe?: { id: string; title: string },
) {
	const file = await exportRecipes({ data: recipe ? { id: recipe.id } : {} })

	const kept = await keep(
		JSON.stringify(file, null, '\t'),
		transferFilename(recipe?.title),
	)

	return kept === false ? undefined : file.recipes.length
}

const recipes = (total: number) => count(total, 'recipe', 'recipes')

// The whole shelf out as a file, and a file back in. This is how recipes move
// between kitchens that do not share a database, such as a preview and the
// live site.
export function useRecipeTransfer(keep: Keep, refresh?: () => Promise<void>) {
	const client = useQueryClient()
	const [busy, setBusy] = useState<'export' | 'import'>()
	const [result, setResult] = useState<{ text: string; failed: boolean }>()

	const exportAll = async () => {
		setBusy('export')
		setResult(undefined)

		try {
			const total = await exportTo(keep)

			if (total !== undefined)
				setResult({ text: `exported ${recipes(total)}`, failed: false })
		} catch {
			setResult({ text: "couldn't export — try again", failed: true })
		} finally {
			setBusy(undefined)
		}
	}

	const importFile = async (file: {
		size: number | null
		text: () => Promise<string>
	}) => {
		if (file.size !== null && file.size > fileMax) {
			setResult({ text: 'that file is too big to import', failed: true })

			return
		}

		setBusy('import')
		setResult(undefined)

		try {
			const { imported, skipped } = await importRecipes({
				data: { text: await file.text() },
			})

			await Promise.all([
				refresh?.(),
				client.invalidateQueries({ queryKey: ['shelf'] }),
			])

			const added = `${recipes(imported)} imported`

			setResult({
				text: skipped ? `${added}, ${skipped} already here` : added,
				failed: false,
			})
		} catch (error) {
			setResult({
				text:
					error instanceof Error && error.message
						? error.message
						: "couldn't import that file — try again",
				failed: true,
			})
		} finally {
			setBusy(undefined)
		}
	}

	return { busy, result, exportAll, importFile }
}
