import { useQueryClient } from '@tanstack/react-query'
import {
	useEffect,
	useOptimistic,
	useRef,
	useState,
	useTransition,
} from 'react'
import { toast } from 'sonner'

import {
	addGroceries,
	deleteGrocery,
	renameGrocery,
} from '@/lib/groceries/server'
import {
	createPantryItems,
	deletePantryItem,
	keepPantryItem,
	listPantry,
	restockPantryItem,
	restorePantryItem,
	setPantryItemBrand,
	setPantryItemCount,
	setPantryItemFrozen,
	setPantryItemLevel,
} from '@/lib/pantry/server'

import { groceryCountKey } from '../groceries/added'
import { stepShopping } from '../groceries/amounts'
import { pantryNameOf } from '../groceries/list'
import { withAmountSaid } from '../recipes/use-recipe-shop'
import { undoToast } from '../utils/undo-toast'
import { categorizeIngredient } from './catalog'
import { findInPantry, foodOf } from './foods'
import {
	pantryQuantityMax,
	type PantryCategory,
	type PantryLevel,
} from './model'
import { groceryLinesKey } from './use-pantry'

export type PantryItem = NonNullable<
	Awaited<ReturnType<typeof listPantry>>
>[number]

// A food's line waiting on the grocery list.
export type ListLine = { id: string; text: string }

// A food the kitchen doesn't keep yet.
export type NewFood = { name: string; category: PantryCategory }

// Puts a food in the kitchen and says so. It comes off again where it shows, so
// there's no undo. `refresh` reads the kitchen again.
export async function keepFood(food: NewFood, refresh: () => Promise<void>) {
	try {
		const [made] = await createPantryItems({ data: [food] })
		await refresh()

		if (made) toast(`added ${food.name}`)
	} catch {
		toast.error(`couldn't add ${food.name} — try again`)
	}
}

// Puts in what the cook typed, by the food it is. What's kept already isn't
// added twice: it's bought again if it was low, out or past its days.
async function stock(line: string, refresh: () => Promise<void>) {
	const name = pantryNameOf(line)

	try {
		const kept = findInPantry(line, (await listPantry()) ?? [])

		if (!kept) {
			await keepFood({ name, category: categorizeIngredient(name) }, refresh)

			return name
		}

		if (kept.level === 'plenty' && !kept.stale && !kept.expired)
			toast(`you already have ${kept.name}`)
		else {
			await restockPantryItem({ data: { id: kept.id } })
			await refresh()
			toast(`restocked ${kept.name}`)
		}

		return kept.name
	} catch {
		toast.error(`couldn't add ${name} — try again`)

		return undefined
	}
}

let stocking: Promise<unknown> = Promise.resolve()

// One at a time, so the same food added twice in a row finds the first there.
export function stockFood(line: string, refresh: () => Promise<void>) {
	const stocked = stocking.then(() => stock(line, refresh))

	stocking = stocked

	return stocked
}

// Removed at once, on the server too, so it never comes back on its own; undo
// puts it back as it was, dates and count and all. `show` hides it meanwhile.
export function takeOffFood(
	food: { id: string; name: string },
	refresh: () => Promise<void>,
	show: (shown: boolean) => void,
) {
	show(false)

	// Undo runs even if only the refresh fails.
	const removed = deletePantryItem({ data: { id: food.id } })

	removed.then(
		() => refresh().catch(() => undefined),
		() => {
			show(true)
			toast.error(`couldn't remove ${food.name} — try again`)
		},
	)

	async function restore() {
		try {
			const item = await removed

			if (item)
				await restorePantryItem({
					data: { ...item, spriteKey: item.spriteKey ?? undefined },
				})
			await refresh()
			show(true)
		} catch {
			toast.error(`couldn't bring back ${food.name} — try again`)
		}
	}

	undoToast(`removed ${food.name}`, () => void restore())
}

const stepped = (line: ListLine, by: 1 | -1) => ({
	id: line.id,
	text: stepShopping(withAmountSaid(line.text), by).slice(0, 200),
})

// What the kitchen holds, and everything done to it: shown at once, sent
// behind. `refresh` reads the kitchen and the list again, and settles once
// the new ones are on screen.
export function useKitchen({
	saved,
	waiting,
	refresh,
}: {
	saved: PantryItem[]
	// What is still to buy.
	waiting: readonly ListLine[]
	refresh: () => Promise<void>
}) {
	const client = useQueryClient()

	// A removed item leaves the list at once, and comes back only by its undo.
	const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set())
	// Foods on their way onto the list, and into the kitchen.
	const [listing, setListing] = useState<ReadonlySet<string>>(() => new Set())
	const [adding, setAdding] = useState<readonly NewFood[]>([])

	// A level or count changed shows at the tap, until the kitchen is read
	// again.
	const [shown, patch] = useOptimistic(
		saved,
		(now, change: { id: string; fields: Partial<PantryItem> }) =>
			now.map((item) =>
				item.id === change.id ? { ...item, ...change.fields } : item,
			),
	)

	// While a line changes, its stepper waits, so a quick second tap doesn't
	// step from the same amount again.
	const [changing, startChange] = useTransition()

	const items = shown.filter((item) => !hidden.has(item.id))

	const lineOf = (item: PantryItem) =>
		waiting.find((line) => findInPantry(line.text, [item]))

	function show(id: string, on: boolean) {
		setHidden((now) => {
			const next = new Set(now)

			if (on) next.delete(id)
			else next.add(id)

			return next
		})
	}

	// Sends a change, then reads the kitchen again. Given what it changes, the
	// page shows it at once; a failure shows the kitchen as the server has it.
	function change(
		send: () => Promise<object | null | void>,
		failed: string,
		shows?: { id: string; fields: Partial<PantryItem> },
	) {
		startChange(async () => {
			if (shows) patch(shows)

			try {
				await send()
			} catch {
				toast.error(`${failed} — try again`)
			}

			// The change is made; a failed read leaves the page.
			await refresh().catch(() => undefined)
			// Pages that read the list apart from their loader read it again.
			void client.invalidateQueries({ queryKey: groceryLinesKey })
		})
	}

	const recount = () =>
		void client.invalidateQueries({ queryKey: groceryCountKey })

	const listFailed = "couldn't change your list"

	const remove = (item: PantryItem) =>
		takeOffFood(item, refresh, (shown) => show(item.id, shown))

	// Kept at a tap; undo takes it back off.
	async function keep(food: NewFood) {
		setAdding((now) => [...now, food])
		await keepFood(food, refresh)
		setAdding((now) => now.filter((each) => each.name !== food.name))
	}

	// Onto the grocery list, as its name or as so much of it.
	async function list(item: PantryItem, text = item.name) {
		setListing((now) => new Set(now).add(item.id))

		try {
			await addGroceries({ data: [{ text: text.slice(0, 200) }] })
			recount()
			toast(`added ${item.name} to your list`)
			await refresh()
		} catch {
			toast.error(`couldn't add ${item.name} — try again`)
		}

		void client.invalidateQueries({ queryKey: groceryLinesKey })
		setListing((now) => {
			const next = new Set(now)
			next.delete(item.id)

			return next
		})
	}

	const update = (
		item: PantryItem,
		send: () => Promise<object | null | void>,
		fields?: Partial<PantryItem>,
	) =>
		change(
			send,
			`couldn't change ${item.name}`,
			fields && { id: item.id, fields },
		)

	return {
		items,
		// Food whose days are up is not counted on anywhere, but it is not
		// dropped either: it waits at the top for the cook to say.
		kept: items.filter((item) => !item.expired),
		toCheck: items.filter((item) => item.expired),
		adding,
		changing,
		lineOf,
		isListing: (item: PantryItem) => listing.has(item.id),
		remove,
		keep: (food: NewFood) => void keep(food),
		list: (item: PantryItem, text?: string) => void list(item, text),
		step: (line: ListLine, by: 1 | -1) =>
			change(() => renameGrocery({ data: stepped(line, by) }), listFailed),
		unlist: (line: ListLine) =>
			change(async () => {
				await deleteGrocery({ data: { id: line.id } })
				recount()
			}, listFailed),
		// Its days are up, but it's there and still good.
		stillThere: (item: PantryItem) =>
			update(item, () => keepPantryItem({ data: { id: item.id } })),
		setLevel: (item: PantryItem, level: PantryLevel) =>
			update(item, () => setPantryItemLevel({ data: { id: item.id, level } }), {
				level,
			}),
		setBrand: (item: PantryItem, brand: string | null) =>
			update(
				item,
				() => setPantryItemBrand({ data: { id: item.id, brand: brand ?? '' } }),
				{ brand },
			),
		setCount: (item: PantryItem, quantity: number) =>
			update(
				item,
				() => setPantryItemCount({ data: { id: item.id, count: quantity } }),
				{ quantity },
			),
		// Bought more: a pack's worth onto the count, or just plenty.
		restock: (item: PantryItem, added?: number) =>
			update(item, () =>
				restockPantryItem({
					data: added ? { id: item.id, added } : { id: item.id },
				}),
			),
		// Into the freezer, to keep for months, or back out of it.
		freeze: (item: PantryItem, frozen: boolean) =>
			update(item, async () => {
				await setPantryItemFrozen({ data: { id: item.id, frozen } })
				toast(
					frozen
						? `${item.name} is in the freezer`
						: `${item.name} is out of the freezer`,
				)
			}),
	}
}

export type Kitchen = ReturnType<typeof useKitchen>

// The sizes a food is bought in, and whether it's kept one by one, so it can
// also say how many.
export function packsOf(item: { name: string }) {
	const food = foodOf(item.name)
	const counted = food?.kind === 'count'

	return { counted, packs: counted ? food.packs : [] }
}

// Why a kept food might be bought: it's low, it's out, or there's enough
// but more is wanted. None picked means there's enough. Low and out are the
// pantry's to say; extra is having it and listing it anyway, so picking it
// lists the food, and unpicking it takes it off.
export const needs = [
	{ need: 'low', label: 'low' },
	{ need: 'out', label: 'out' },
	{ need: 'extra', label: 'want more' },
] as const

type Need = (typeof needs)[number]['need']

export function useNeed({
	name,
	level,
	line,
	onLevel,
	onAdd,
	onTakeOff,
}: {
	name: string
	level: PantryLevel
	// The food's line waiting on the grocery list, if there is one.
	line: ListLine | undefined
	onLevel: (level: PantryLevel) => void
	onAdd: (text: string) => void
	onTakeOff: (line: ListLine) => void
}) {
	const [text, setText] = useState(() => withAmountSaid(name))

	const need: Need | undefined =
		level === 'plenty' ? (line ? 'extra' : undefined) : level

	function pick(next: Need) {
		if (need === next) {
			if (next === 'extra') {
				if (line) onTakeOff(line)
			} else onLevel('plenty')

			return
		}

		if (next === 'extra') {
			if (level !== 'plenty') onLevel('plenty')

			if (!line) onAdd(text)
		} else onLevel(next)
	}

	return {
		need,
		pick,
		// How much to get, as the list will say it.
		text,
		least: stepShopping(text, -1) === text,
		step: (by: 1 | -1) => setText((now) => stepShopping(now, by)),
	}
}

// A count for food kept one by one, if the cook keeps one. Taps show at once
// and only the count they settle on is saved, so quick taps all land.
export function useSettledCount(
	saved: number | null,
	onCount: (count: number) => void,
) {
	const [shown, setShown] = useState(saved)
	const now = shown ?? 0
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
	const waiting = useRef<number>(undefined)
	const send = useRef(onCount)

	useEffect(() => {
		send.current = onCount
	})

	// A count still waiting when the sheet closes is saved, not lost.
	useEffect(
		() => () => {
			clearTimeout(timer.current)

			if (waiting.current !== undefined) send.current(waiting.current)
		},
		[],
	)

	function step(by: 1 | -1) {
		const bounded = Math.min(pantryQuantityMax, Math.max(0, now + by))

		setShown(bounded)
		waiting.current = bounded
		clearTimeout(timer.current)
		timer.current = setTimeout(() => {
			waiting.current = undefined
			send.current(bounded)
		}, 500)
	}

	return { shown, step, none: now <= 0, most: now >= pantryQuantityMax }
}
