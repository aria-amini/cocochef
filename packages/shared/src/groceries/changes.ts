import {
	addGroceries,
	clearCheckedGroceries,
	clearGroceries,
	deleteGrocery,
	joinGrocery,
	type listGroceries,
	renameGrocery,
	restoreCart,
	setGroceryBrand,
	setGroceryChecked,
} from '@/lib/groceries/server'

import { ingredientCategory } from '../recipes/ingredient-groups'
import { cookHeader } from '../utils/cook-header'
import { type Sent, unreachableStatus } from './change-queue'
import type { GroceryInput } from './input'

export type GroceryItem = NonNullable<
	Awaited<ReturnType<typeof listGroceries>>
>[number]

type Item = GroceryItem

type PutAway = Awaited<ReturnType<typeof clearCheckedGroceries>>['undo']

// What a clear did: how many foods it put in the pantry, and how to take it back.
export type Cleared = { put: number; undo: PutAway }

// A change to the list, as plain data: it may be kept on the device and sent by
// a later version of the app, so one that changes shape needs a new queue name
// (in-turn.ts).
export type Change =
	| { kind: 'add'; items: Item[]; inputs: GroceryInput[] }
	| { kind: 'check'; id: string; checkedAt: string | null }
	| { kind: 'rename'; id: string; text: string }
	| { kind: 'brand'; id: string; brand: string | null }
	| { kind: 'share'; id: string; text: string; recipes: Item['recipes'] }
	| { kind: 'remove'; id: string }
	// Ticked lines, into the pantry.
	| { kind: 'clear'; items: Item[] }
	// Any lines, into nowhere.
	| { kind: 'empty'; items: Item[] }
	// Either of those taken back.
	| { kind: 'restore'; items: Item[]; undo: PutAway }

// On the website, a gateway's own error page, as during a deploy, would read as
// the server saying no. The phone app's calls say so themselves.
const reach: typeof fetch = async (...request) => {
	const response = await fetch(...request)

	if (unreachableStatus.has(response.status))
		throw new TypeError(`no answer: ${response.status}`)

	// What the server throws arrives without its status.
	if (response.status === 401)
		throw Object.assign(new Error('signed out'), { status: 401 })

	return response
}

const idsOf = (items: readonly Item[]) => items.map((item) => item.id)

// Hands back what a clear did, or nothing when it was done already and only the
// answer was lost: there's nothing to undo it with.
export async function sendChange(
	change: Change,
	signal: AbortSignal,
	by?: string,
): Promise<Cleared | undefined> {
	const headers: Record<string, string> = by ? { [cookHeader]: by } : {}
	const how = { signal, fetch: reach, headers }

	switch (change.kind) {
		case 'add':
			await addGroceries({ data: change.inputs, ...how })

			return undefined
		case 'check':
			await setGroceryChecked({
				data: { id: change.id, checked: !!change.checkedAt },
				...how,
			})

			return undefined
		case 'rename':
			await renameGrocery({
				data: { id: change.id, text: change.text },
				...how,
			})

			return undefined
		case 'brand':
			await setGroceryBrand({
				data: { id: change.id, brand: change.brand ?? '' },
				...how,
			})

			return undefined
		case 'share':
			await joinGrocery({
				data: {
					id: change.id,
					recipeIds: change.recipes.map((recipe) => recipe.id),
					text: change.text,
				},
				...how,
			})

			return undefined
		case 'remove':
			await deleteGrocery({ data: { id: change.id }, ...how })

			return undefined
		case 'clear': {
			const { restocked, added, undo } = await clearCheckedGroceries({
				data: { ids: idsOf(change.items) },
				...how,
			})

			return undo.lines.length ? { put: restocked + added, undo } : undefined
		}

		case 'empty': {
			const { undo } = await clearGroceries({
				data: { ids: idsOf(change.items) },
				...how,
			})

			return undo.lines.length ? { put: 0, undo } : undefined
		}

		case 'restore':
			await restoreCart({ data: change.undo, ...how })

			return undefined
	}
}

// A kept change, its items' dates as dates again.
export function parseChange(kept: string): Change | undefined {
	try {
		const change: Change = JSON.parse(kept)

		if (!('items' in change)) return change

		return {
			...change,
			items: change.items.map((item) => ({
				...item,
				createdAt: new Date(item.createdAt),
				checkedAt: item.checkedAt && new Date(item.checkedAt),
			})),
		}
	} catch {
		return undefined
	}
}

// The list as it will be once a change lands, shown at once so a tick in the
// store never waits on the network. On a list that has the change already, it
// does nothing.
export function applyChange(items: Item[], change: Change): Item[] {
	const edit = (id: string, to: (item: Item) => Partial<Item>) =>
		items.map((item) => (item.id === id ? { ...item, ...to(item) } : item))

	switch (change.kind) {
		case 'add':
		case 'restore': {
			const known = new Set(idsOf(items))

			return [...items, ...change.items.filter((item) => !known.has(item.id))]
		}

		case 'check':
			return edit(change.id, (item) =>
				!!item.checkedAt === !!change.checkedAt
					? {}
					: { checkedAt: change.checkedAt ? new Date(change.checkedAt) : null },
			)
		case 'rename':
			return edit(change.id, () => ({
				text: change.text,
				category: ingredientCategory(change.text),
			}))
		case 'brand':
			return edit(change.id, () => ({ brand: change.brand }))
		case 'share':
			return edit(change.id, ({ recipes }) => ({
				text: change.text,
				recipes: [
					...recipes,
					...change.recipes.filter(
						(recipe) => !recipes.some(({ id }) => id === recipe.id),
					),
				],
			}))
		case 'remove':
			return items.filter((item) => item.id !== change.id)
		case 'clear':
		case 'empty': {
			const gone = new Set(idsOf(change.items))

			return items.filter((item) => !gone.has(item.id))
		}
	}
}

// How many changes had landed when a list was read, so those aren't shown over
// it again. One not read here has none of them.
const readAfter = new WeakMap<readonly Item[], number>()

export function markRead(items: Item[], landings: number) {
	readAfter.set(items, landings)
}

// A list as read, under the changes it doesn't have yet, and what of it is on
// its way to the pantry.
export function shownList(saved: Item[], changes: readonly Sent<Change>[]) {
	const had = readAfter.get(saved) ?? 0

	const over = changes.flatMap(({ change, landed }) =>
		landed === undefined || landed > had ? [change] : [],
	)

	const items = over.reduce(applyChange, saved)
	const here = new Set(idsOf(items))

	return {
		items,
		leaving: over.flatMap((change) =>
			change.kind === 'clear'
				? change.items.filter((item) => !here.has(item.id))
				: [],
		),
	}
}
