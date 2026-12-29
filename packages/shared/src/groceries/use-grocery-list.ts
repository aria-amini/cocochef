import { useQueryClient } from '@tanstack/react-query'
import {
	startTransition,
	useEffect,
	useOptimistic,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react'
import { toast } from 'sonner'

import {
	addGroceries,
	clearCheckedGroceries,
	deleteGrocery,
	type listGroceries,
	renameGrocery,
	restoreCart,
	setGroceryBrand,
	setGroceryChecked,
} from '@/lib/groceries/server'

import { plansKey } from '../cooking/use-plans'
import { ingredientCategory } from '../recipes/ingredient-groups'
import { count } from '../utils/count'
import { undoToast } from '../utils/undo-toast'
import { groceryCountKey } from './added'
import { sameItem, type GroceryInput } from './model'

export type GroceryItem = NonNullable<
	Awaited<ReturnType<typeof listGroceries>>
>[number]

type Item = GroceryItem

type Change =
	| { kind: 'add'; items: Item[] }
	| { kind: 'check'; id: string; checked: boolean }
	| { kind: 'rename'; id: string; text: string }
	| { kind: 'brand'; id: string; brand: string | null }
	| { kind: 'remove'; id: string }
	| { kind: 'clear' }

// The list as it will be once a change lands, shown at once so a tick in the
// store never waits on the network.
function applyChange(items: Item[], change: Change): Item[] {
	switch (change.kind) {
		case 'add': {
			// The server's copy may land while the shown one is still here.
			const known = new Set(items.map((item) => item.id))

			return [...items, ...change.items.filter((item) => !known.has(item.id))]
		}

		case 'check':
			return items.map((item) =>
				item.id === change.id
					? { ...item, checkedAt: change.checked ? new Date() : null }
					: item,
			)
		case 'rename':
			return items.map((item) =>
				item.id === change.id
					? {
							...item,
							text: change.text,
							category: ingredientCategory(change.text),
						}
					: item,
			)
		case 'brand':
			return items.map((item) =>
				item.id === change.id ? { ...item, brand: change.brand } : item,
			)
		case 'remove':
			return items.filter((item) => item.id !== change.id)
		case 'clear':
			return items.filter((item) => !item.checkedAt)
	}
}

// A typed item as it shows before the server has it, under the id the server
// will keep for it.
const draftItem = (text: string): Item => ({
	id: crypto.randomUUID(),
	userId: '',
	text,
	category: ingredientCategory(text),
	brand: null,
	recipes: [],
	checkedAt: null,
	stockedId: null,
	stockedWas: null,
	createdAt: new Date(),
})

// When an item was ticked, or 0 while it is still to buy.
const tickedAt = (item: Item) => item.checkedAt?.getTime() ?? 0

// How long the list holds still after the last tick: long enough to see the
// tick land, short enough that the move follows it.
const settleAfter = 500

// The list sorted the way the shop walks it, by aisle, or by what each item
// is for, a recipe at a time. Remembered on this device.
export type Sorting = 'aisle' | 'recipe'

const sortingKey = 'groceries-sorting'

const sortingListeners = new Set<() => void>()

function readSorting(): Sorting {
	try {
		return localStorage.getItem(sortingKey) === 'recipe' ? 'recipe' : 'aisle'
	} catch {
		// No storage: by aisle.
		return 'aisle'
	}
}

// The server draws it by aisle; the browser reads what was picked last.
function useSorting() {
	const sorting = useSyncExternalStore(
		(listener) => {
			sortingListeners.add(listener)

			return () => sortingListeners.delete(listener)
		},
		readSorting,
		() => 'aisle' as const,
	)

	const sort = (next: Sorting) => {
		try {
			localStorage.setItem(sortingKey, next)
		} catch {
			// Not kept; the switch still moves for this visit.
		}

		sortingListeners.forEach((listener) => listener())
	}

	return [sorting, sort] as const
}

// Each recipe the list holds food for, in the order its food came, then
// what was added by hand. A food for two recipes sits under the first.
export function byRecipe(items: Item[]) {
	const groups = new Map<
		string,
		{ key: string; label: string; items: Item[] }
	>()

	const byHand: Item[] = []

	for (const item of [...items].sort(
		(a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
	)) {
		const recipe = item.recipes[0]

		if (!recipe) {
			byHand.push(item)
			continue
		}

		const group = groups.get(recipe.id) ?? {
			key: recipe.id,
			label: recipe.title,
			items: [],
		}

		group.items.push(item)
		groups.set(recipe.id, group)
	}

	return [
		...groups.values(),
		...(byHand.length
			? [{ key: 'other', label: 'no recipe', items: byHand }]
			: []),
	]
}

// The grocery list, and everything done to it: shown at once, and sent one
// change after another. `refresh` reads the list again, and settles once the
// new one is on screen.
export function useGroceryList(saved: Item[], refresh: () => Promise<void>) {
	const client = useQueryClient()
	const [items, apply] = useOptimistic(saved, applyChange)
	const [picked, setSorting] = useSorting()
	// Sorting by recipe needs a recipe to sort by; until one is on the list,
	// it's by aisle and there's nothing to switch.
	const sortable = items.some((item) => item.recipes.length)
	const sorting: Sorting = sortable ? picked : 'aisle'

	// While items are ticked one after another, the list holds still: a row
	// ticked or unticked shows its tick where it is, and slides to its new box
	// only once the ticking stops, so the next tap never lands on a row that
	// just moved. Held, each row keeps the box it was in and its place there:
	// when it was ticked, or 0 if it was not.
	const [held, setHeld] = useState<ReadonlyMap<string, number>>()
	const thaw = useRef<ReturnType<typeof setTimeout>>(undefined)

	useEffect(() => () => clearTimeout(thaw.current), [])

	function hold() {
		setHeld(
			(now) => now ?? new Map(items.map((item) => [item.id, tickedAt(item)])),
		)
		clearTimeout(thaw.current)
		thaw.current = setTimeout(() => setHeld(undefined), settleAfter)
	}

	// The item just added, lit for a moment so the eye finds its aisle.
	const [fresh, setFresh] = useState<string>()

	useEffect(() => {
		if (!fresh) return
		const timer = setTimeout(() => setFresh(undefined), 1500)

		return () => clearTimeout(timer)
	}, [fresh])

	const inCart = items.filter((item) => item.checkedAt)

	// Changes reach the server one after another, so a tick sent right after
	// an add waits for the add to land.
	const sending = useRef<Promise<void>>(undefined)

	// Settles once it is saved, with whether it was.
	function change(next: Change, send: () => Promise<void>) {
		let settle: (saved: boolean) => void = () => undefined
		const settled = new Promise<boolean>((resolve) => (settle = resolve))

		startTransition(async () => {
			let saved = true

			apply(next)

			const sent = (sending.current ?? Promise.resolve()).then(send)
			sending.current = sent.catch(() => undefined)

			try {
				await sent
			} catch {
				saved = false
				toast.error("couldn't update the list — try again")
			}

			settle(saved)

			// Drops any read already on its way, which started before this change,
			// and waits for the fresh one (sync), so the tick shown stays until it
			// lands.
			await Promise.all([
				refresh().catch(() => undefined),
				client.invalidateQueries({ queryKey: groceryCountKey }),
				client.invalidateQueries({ queryKey: plansKey }),
			])
		})

		return settled
	}

	// A tick only puts the item in the cart. The kitchen hears about it when
	// the cart is cleared.
	function check(item: Item, checked: boolean) {
		hold()
		void change({ kind: 'check', id: item.id, checked }, async () => {
			await setGroceryChecked({ data: { id: item.id, checked } })
		})
	}

	// Putting away is one tap: what is in the cart goes into the kitchen, and
	// the toast can take it back, the list and the pantry as they were.
	function putAway() {
		return change({ kind: 'clear' }, async () => {
			const done = await clearCheckedGroceries()
			const put = done.restocked + done.added

			undoToast(
				put
					? `put ${count(put, 'thing', 'things')} in your pantry`
					: 'cleared your cart',
				() =>
					void change({ kind: 'add', items: inCart }, async () => {
						await restoreCart({ data: done.undo })
					}),
				'put-away',
			)
		})
	}

	function add(text: string) {
		const same = items.find((item) => sameItem(item.text) === sameItem(text))

		// An item already on the list is not added twice; one already in the
		// cart comes back out of it.
		if (same) {
			if (same.checkedAt) {
				check(same, false)
				toast('back on your list')
			} else toast('already on your list')

			return
		}

		const draft = draftItem(text)

		setFresh(draft.id)
		void change({ kind: 'add', items: [draft] }, async () => {
			await addGroceries({ data: [{ id: draft.id, text }] })
		})
	}

	// Puts a removed item back as it was, from the same recipe.
	function restore(item: Item) {
		const back: Item = { ...item, id: crypto.randomUUID() }

		const input: GroceryInput = {
			id: back.id,
			text: back.text,
			brand: back.brand,
		}

		if (back.recipes.length)
			input.recipeIds = back.recipes.map((recipe) => recipe.id)

		void change({ kind: 'add', items: [back] }, async () => {
			await addGroceries({ data: [input] })

			if (back.checkedAt)
				await setGroceryChecked({ data: { id: back.id, checked: true } })
		})
	}

	function remove(item: Item) {
		void change({ kind: 'remove', id: item.id }, async () => {
			await deleteGrocery({ data: { id: item.id } })
		})

		// A slip of the thumb is one tap from undone.
		undoToast(`removed ${item.text}`, () => restore(item))
	}

	function rename(item: Item, text: string) {
		void change({ kind: 'rename', id: item.id, text }, async () => {
			await renameGrocery({ data: { id: item.id, text } })
		})
	}

	function brand(item: Item, next: string | null) {
		void change({ kind: 'brand', id: item.id, brand: next }, async () => {
			await setGroceryBrand({ data: { id: item.id, brand: next ?? '' } })
		})
	}

	// What is still to find, by aisle; what is ticked, last ticked first.
	const placeOf = (item: Item) => held?.get(item.id) ?? tickedAt(item)

	const isCompleted = (item: Item) => placeOf(item) > 0

	const toFind = items.filter((item) => !isCompleted(item))

	const completed = items
		.filter(isCompleted)
		.sort((a, b) => placeOf(b) - placeOf(a))

	return {
		items,
		inCart,
		toFind,
		completed,
		fresh,
		sortable,
		sorting,
		setSorting,
		check,
		putAway,
		add,
		remove,
		rename,
		brand,
	}
}
