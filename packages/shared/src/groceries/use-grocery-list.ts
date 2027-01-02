import { useQueryClient } from '@tanstack/react-query'
import {
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react'
import { toast } from 'sonner'

import { plansKey } from '../cooking/use-plans'
import { ingredientCategory } from '../recipes/ingredient-groups'
import { undoToast } from '../utils/undo-toast'
import { clearedWords, groceryCountKey } from './added'
import {
	type Change,
	type Cleared,
	type GroceryItem,
	shownList,
} from './changes'
import { groceryChanges } from './in-turn'
import type { GroceryInput } from './input'
import { sameItem } from './model'

export type { GroceryItem } from './changes'

type Item = GroceryItem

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
function usePickedSorting() {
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

// How the list is sorted, on any page that shows it. With food for one recipe
// or none, it's by aisle and there's nothing to switch.
export function useSorting(items: readonly Pick<Item, 'recipes'>[]) {
	const [picked, setSorting] = usePickedSorting()

	const recipes = new Set(
		items.flatMap((item) => item.recipes.map((recipe) => recipe.id)),
	)

	const sortable = recipes.size > 1
	const sorting: Sorting = sortable ? picked : 'aisle'

	return { sortable, sorting, setSorting }
}

// Food more than one recipe takes, then each recipe the list holds food for, in
// the order its food came, then what was added by hand.
export function byRecipe<Line extends Pick<Item, 'createdAt' | 'recipes'>>(
	items: readonly Line[],
) {
	const groups = new Map<
		string,
		{ key: string; label: string; items: Line[] }
	>()

	const shared: Line[] = []
	const byHand: Line[] = []

	for (const item of [...items].sort(
		(a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
	)) {
		if (item.recipes.length > 1) {
			shared.push(item)
			continue
		}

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
		...(shared.length
			? [{ key: 'shared', label: 'shared', items: shared }]
			: []),
		...groups.values(),
		...(byHand.length
			? [{ key: 'other', label: 'no recipe', items: byHand }]
			: []),
	]
}

// The grocery list, and everything done to it: shown at once, and sent one
// change after another, whenever there's a signal to send it with. `refresh`
// reads the list again, and settles once the new one is on screen.
export function useGroceryList(saved: Item[], refresh: () => Promise<void>) {
	const client = useQueryClient()

	const { changes, stalled } = useSyncExternalStore(
		groceryChanges.subscribe,
		groceryChanges.read,
		groceryChanges.readNone,
	)

	const { items, leaving: onTheirWay } = useMemo(
		() => shownList(saved, changes),
		[saved, changes],
	)

	const { sortable, sorting, setSorting } = useSorting(items)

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

	// Settles once it is saved, or kept here to send when there's a signal, with
	// whether it stands. `landed` hears what the server did, however late, and
	// `after` runs once the list has been read again.
	async function change(
		next: Change,
		landed?: (cleared?: Cleared) => void,
		after?: () => void,
	) {
		const outcome = await groceryChanges.add(next, landed)

		// With no signal there's nothing to read: that's done once it's sent
		// (use-grocery-queue.ts). Signed out, reading leads to the sign-in page.
		if (outcome === 'waiting') after?.()
		else
			// Drops any read already on its way, which started before this change.
			// Until the fresh one lands, the change shows over the old.
			void Promise.all([
				refresh().catch(() => undefined),
				client.invalidateQueries({ queryKey: groceryCountKey }),
				client.invalidateQueries({ queryKey: plansKey }),
			]).then(after)

		return outcome !== 'refused'
	}

	// A tick only puts the item in the cart. The kitchen hears about it when
	// the cart is cleared.
	function check(item: Item, checked: boolean) {
		hold()
		void change({
			kind: 'check',
			id: item.id,
			checkedAt: checked ? new Date().toISOString() : null,
		})
	}

	// Off the list, and not in the pantry yet as far as this page has read.
	const [leaving, setLeaving] = useState<Item[]>([])
	const clearing = useRef<Promise<boolean>>(undefined)

	// Clears the lines, with a toast that can put them back.
	function clearLines(
		kind: 'clear' | 'empty',
		lines: Item[],
		after?: () => void,
	) {
		const sent = change(
			{ kind, items: lines },
			(cleared) => {
				if (!cleared) return

				const { put, undo } = cleared

				undoToast(
					clearedWords(put),
					() => void change({ kind: 'restore', items: lines, undo }),
				)
			},
			after,
		)

		clearing.current = sent
		void sent.finally(() => (clearing.current = undefined))

		return sent
	}

	// What's ticked goes off the list in one tap, and the toast can put it back.
	// It's home now, so the pantry has it.
	function clearTicked() {
		// A second tap clears nothing more, and would take the undo's place.
		if (clearing.current) return clearing.current

		setLeaving(inCart)

		return clearLines('clear', inCart, () => setLeaving([]))
	}

	// The whole list goes in one tap, ticked or not, and the toast can put it
	// back. None of it was bought, so the pantry hears nothing.
	function clearAll() {
		if (!clearing.current) void clearLines('empty', items)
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
		void change({
			kind: 'add',
			items: [draft],
			inputs: [{ id: draft.id, text }],
		})
	}

	// Food for the recipes that need it, all at once.
	function addFor(
		foods: readonly {
			text: string
			recipes: readonly { id: string; title: string }[]
			onto?: string
		}[],
	) {
		// More on a line that's there for another recipe, never a second line.
		for (const { onto, text, recipes } of foods) {
			const line = items.find((item) => item.id === onto)

			if (!line) continue

			void change({
				kind: 'share',
				id: line.id,
				text,
				recipes: recipes.map((recipe) => ({ ...recipe, made: false })),
			})
		}

		const fresh = foods.filter((food) => !food.onto)

		if (!fresh.length) return

		const drafts = fresh.map(({ text, recipes }) => ({
			...draftItem(text),
			recipes: recipes.map((recipe) => ({ ...recipe, made: true })),
		}))

		void change({
			kind: 'add',
			items: drafts,
			inputs: drafts.map(({ id, text, recipes }) => ({
				id,
				text,
				recipeIds: recipes.map((recipe) => recipe.id),
			})),
		})
	}

	// Puts a removed item back as it was, from the same recipe.
	function restore(item: Item) {
		const back: Item = { ...item, id: crypto.randomUUID() }

		const idsOf = (made: boolean) =>
			back.recipes.flatMap((each) => (each.made === made ? [each.id] : []))

		// The recipes the line was added for, then the ones it was only shared
		// with, whose going leaves it on the list.
		const input: GroceryInput[] = [
			{
				id: back.id,
				text: back.text,
				brand: back.brand,
				recipeIds: idsOf(true),
			},
		]

		if (idsOf(false).length)
			input.push({ text: back.text, recipeIds: idsOf(false) })

		void change({ kind: 'add', items: [back], inputs: input })

		if (back.checkedAt)
			void change({
				kind: 'check',
				id: back.id,
				checkedAt: back.checkedAt.toISOString(),
			})
	}

	function remove(item: Item) {
		void change({ kind: 'remove', id: item.id })

		// A slip of the thumb is one tap from undone.
		undoToast(`removed ${item.text}`, () => restore(item))
	}

	const rename = (item: Item, text: string) =>
		void change({ kind: 'rename', id: item.id, text })

	const brand = (item: Item, next: string | null) =>
		void change({ kind: 'brand', id: item.id, brand: next })

	// What is still to find, by aisle.
	const placeOf = (item: Item) => held?.get(item.id) ?? tickedAt(item)

	const toFind = items.filter((item) => placeOf(item) === 0)

	return {
		items,
		inCart,
		toFind,
		fresh,
		sortable,
		sorting,
		setSorting,
		check,
		clearTicked,
		clearAll,
		leaving: [...new Set([...leaving, ...onTheirWay])],
		// How many changes are kept here until there's a signal to send them.
		unsent: stalled
			? changes.filter((each) => each.landed === undefined).length
			: 0,
		add,
		addFor,
		remove,
		rename,
		brand,
	}
}
