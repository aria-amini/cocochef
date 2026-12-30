import { useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { toast } from 'sonner'

import {
	addGroceries,
	clearCheckedGroceries,
	deleteGrocery,
	listGroceries,
	renameGrocery,
	restoreCart,
	setGroceryChecked,
} from '@/lib/groceries/server'

import { plansKey } from '../cooking/use-plans'
import { groceryLinesKey, useGroceryLines } from '../pantry/use-pantry'
import { ingredientCategory } from '../recipes/ingredient-groups'
import { undoToast } from '../utils/undo-toast'
import { clearedWords, groceryCountKey } from './added'
import { shelved } from './aisles'
import { sameItem } from './model'

// Every change to the list, from any page, reaches the server in the order made:
// a tick right after an add finds it there, and one made on home doesn't land
// after its untick in the shop.
let last: Promise<unknown> = Promise.resolve()

export function inTurn<T>(send: () => Promise<T>): Promise<T> {
	const sent = last.then(send)

	last = sent.catch(() => undefined)

	return sent
}

// Once every change so far has landed.
export const groceriesSettled = () => last

// Food another page was still adding is on the list once, under that page's id:
// what's done to the line added here is done to that one.
const keptAs = new Map<string, string>()

export const kept = (id: string) => keptAs.get(id) ?? id

async function sendNew(line: {
	id: string
	text: string
	brand?: string | null
	recipeIds?: string[]
}) {
	keptAs.delete(line.id)

	const added = await addGroceries({ data: [line] })

	if (added.some((row) => row.id === line.id)) return

	const same = (await listGroceries())?.find(
		(row) => !row.checkedAt && sameItem(row.text) === sameItem(line.text),
	)

	if (same) keptAs.set(line.id, same.id)
}

type Lines = NonNullable<ReturnType<typeof useGroceryLines>['data']>

// The list at a glance, wherever the cook is: what is on it, in the order the
// shop is walked, ticked and added to from here.
export function useNextGrocery(
	enabled: boolean,
	read?: Awaited<ReturnType<typeof listGroceries>>,
) {
	const client = useQueryClient()
	const lines = useGroceryLines(enabled, read).data ?? []

	const walked = shelved(
		lines.map((line) => ({ ...line, category: ingredientCategory(line.text) })),
	).flatMap((aisle) => aisle.items)

	// The list is read again once the last change has landed.
	const sending = useRef<object>(undefined)

	async function change(
		next: (now: Lines) => Lines,
		send: () => Promise<object | null | void>,
	) {
		await client.cancelQueries({ queryKey: groceryLinesKey })
		client.setQueryData<Lines>(groceryLinesKey, (now) => next(now ?? []))

		const sent = inTurn(send).catch(() => {
			toast.error("couldn't update the list — try again")
		})

		sending.current = sent
		await sent

		if (sending.current !== sent) return

		void client.invalidateQueries({ queryKey: groceryLinesKey })
		void client.invalidateQueries({ queryKey: groceryCountKey })
		void client.invalidateQueries({ queryKey: plansKey })
	}

	const tick = (id: string, checked = true) =>
		change(
			(now) =>
				now.map((line) =>
					line.id === id ? { ...line, inCart: checked } : line,
				),
			() => setGroceryChecked({ data: { id: kept(id), checked } }),
		)

	// Its amount stepped, or its name changed.
	const rename = (id: string, text: string) =>
		change(
			(now) => now.map((line) => (line.id === id ? { ...line, text } : line)),
			() => renameGrocery({ data: { id: kept(id), text } }),
		)

	const lineFor = (text: string) =>
		lines.find((line) => sameItem(line.text) === sameItem(text))

	// Food already on the list isn't added twice; in the cart, it comes back out.
	// Without a brand, it takes the one the pantry has.
	function add(text: string, brand: string | null = null) {
		const same = lineFor(text)

		if (same) return same.inCart ? tick(same.id, false) : undefined

		const id = crypto.randomUUID()

		return change(
			(now) => [
				...now,
				{
					id,
					text,
					brand,
					recipes: [],
					inCart: false,
					createdAt: new Date(),
				},
			],
			() => sendNew(brand ? { id, text, brand } : { id, text }),
		)
	}

	// Undo puts it back as it was, for the same recipes and in the cart or not.
	function remove(line: Lines[number]) {
		void change(
			(now) => now.filter((other) => other.id !== line.id),
			() => deleteGrocery({ data: { id: kept(line.id) } }),
		)

		undoToast(`removed ${line.text}`, () => {
			void change(
				(now) => [...now, line],
				async () => {
					await sendNew({
						id: line.id,
						text: line.text,
						brand: line.brand,
						recipeIds: line.recipes.map((recipe) => recipe.id),
					})

					if (line.inCart)
						await setGroceryChecked({
							data: { id: kept(line.id), checked: true },
						})
				},
			)
		})
	}

	// What's ticked goes off the list, and undo puts it back. `refresh` reads the
	// page again, for the food the kitchen now has.
	async function finish(refresh: () => Promise<void>) {
		const bought = lines.filter((line) => line.inCart)
		let done: Awaited<ReturnType<typeof clearCheckedGroceries>> | undefined

		await change(
			(now) => now.filter((line) => !line.inCart),
			async () => {
				done = await clearCheckedGroceries()
			},
		)

		await refresh()

		if (!done) return

		const { undo } = done

		undoToast(
			clearedWords(done.restocked + done.added),
			() =>
				void change(
					(now) => [...now, ...bought],
					() => restoreCart({ data: undo }),
				).then(refresh),
		)
	}

	return {
		lines: walked,
		waiting: walked.filter((line) => !line.inCart),
		total: lines.length,
		inCart: lines.filter((line) => line.inCart),
		tick,
		rename,
		add,
		remove,
		finish,
		lineFor,
	}
}
