import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
	addGroceries,
	deleteGrocery,
	leaveGrocery,
	renameGrocery,
} from '@/lib/groceries/server'
import {
	deletePantryItem,
	haveFood,
	setPantryItemLevel,
} from '@/lib/pantry/server'

import { type Plan, usePlan, usePlanWrites } from '../cooking/use-plans'
import { groceryCountKey, showAdded } from '../groceries/added'
import { stepShopping } from '../groceries/amounts'
import { inTurn } from '../groceries/use-next-grocery'
import { foodKey, type Readiness as ReadyCount } from '../pantry/readiness'
import { undoToast } from '../utils/undo-toast'
import { amountOf, withAmount } from './ingredient-line'
import { type RecipeShop, together, withAmountSaid } from './use-recipe-shop'

type Row = RecipeShop['rows'][number]

// A list line with one recipe's share taken back out: nothing, when that was
// all of it. As it was, when the two aren't in the same unit.
function apart(onList: string, share: string) {
	const all = amountOf(onList)
	const one = amountOf(share)

	if (!all || !one || all.unit !== one.unit) return onList

	return all.quantity > one.quantity
		? withAmount(all.quantity - one.quantity, all.unit, all.rest)
		: undefined
}

const count = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`

const withLine =
	(line: string) =>
	(now: ReadonlySet<string>): ReadonlySet<string> =>
		new Set(now).add(line)

const withoutLines =
	(lines: readonly string[]) =>
	(now: ReadonlySet<string>): ReadonlySet<string> =>
		new Set([...now].filter((line) => !lines.includes(line)))

// A write that can be taken back: how, once it's made, or nothing when it
// failed.
type TakeBack = () => Promise<void>

// What a save just did, counted at once while the pantry and the list catch
// up: food said to be out, and food sent to the list. Each write hands back
// how to take it back, for the toast's undo.
function useShopTaps(recipeId: string) {
	const client = useQueryClient()
	const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set())
	const [sent, setSent] = useState<ReadonlySet<string>>(() => new Set())
	const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set())
	const plans = usePlanWrites()

	const refresh = () =>
		Promise.all([
			client.invalidateQueries({ queryKey: ['groceries'] }),
			client.invalidateQueries({ queryKey: groceryCountKey }),
			client.invalidateQueries({ queryKey: ['pantry'] }),
		])

	// Every food goes on the list in the amount the recipe needs. One already
	// there for another recipe stays one line, with this recipe's share added.
	async function send(rows: readonly Row[]): Promise<TakeBack | undefined> {
		if (!rows.length) return async () => {}

		const lines = rows.map((row) => row.line)

		setSent((now) => new Set([...now, ...lines]))

		// Named here, so undo knows which lines to take off.
		const fresh = rows.flatMap((row) =>
			row.elsewhere ? [] : [{ id: crypto.randomUUID(), text: row.adds }],
		)

		const shared = rows.flatMap((row) =>
			row.elsewhere ? [{ ...row.elsewhere, adds: row.adds }] : [],
		)

		try {
			await inTurn(async () => {
				if (fresh.length)
					await addGroceries({
						data: fresh.map((line) => ({
							id: line.id,
							text: line.text.slice(0, 200),
							recipeIds: [recipeId],
						})),
					})

				for (const line of shared) {
					await addGroceries({
						data: [{ text: line.text.slice(0, 200), recipeIds: [recipeId] }],
					})
					await renameGrocery({
						data: {
							id: line.id,
							text: together(line.text, line.adds).slice(0, 200),
						},
					})
				}
			})

			showAdded(rows.length)
			await refresh()

			// Off the list again: lines this made go, and ones shared with
			// another recipe go back to that recipe's share.
			return async () => {
				await inTurn(async () => {
					// All of them land before the next change does, even when one fails.
					const done = await Promise.allSettled([
						...fresh.map((line) => deleteGrocery({ data: { id: line.id } })),
						...shared.map((line) =>
							leaveGrocery({
								data: { id: line.id, recipeId, text: line.text.slice(0, 200) },
							}),
						),
					])

					const failed = done.find((each) => each.status === 'rejected')

					if (failed) throw failed.reason
				})
			}
		} catch {
			toast.error("couldn't add those — try again")

			return undefined
		} finally {
			setSent(withoutLines(lines))
		}
	}

	// Run out: the pantry keeps the food, marked out.
	async function out(row: Row): Promise<TakeBack | undefined> {
		setGone(withLine(row.line))

		try {
			const item = row.item

			if (item)
				await setPantryItemLevel({ data: { id: item.id, level: 'out' } })

			await client.invalidateQueries({ queryKey: ['pantry'] })
			// Read again, the pantry says it: what it says from here on wins.
			setGone(withoutLines([row.line]))

			// Home again, at the level it had.
			return async () => {
				if (item)
					await setPantryItemLevel({
						data: { id: item.id, level: item.level },
					})

				setGone(withoutLines([row.line]))
			}
		} catch {
			toast.error(`couldn't mark ${row.name} out — try again`)
			setGone(withoutLines([row.line]))

			return undefined
		}
	}

	// Home after all: a staple not bought goes in the pantry, so recipes stop
	// asking for it. One the pantry knows is said to be plenty again.
	async function keep(row: Row): Promise<TakeBack | undefined> {
		setKept(withLine(row.line))

		try {
			const item = row.item

			if (item) {
				await setPantryItemLevel({ data: { id: item.id, level: 'plenty' } })
				await client.invalidateQueries({ queryKey: ['pantry'] })
				// Read again, the pantry says it: what it says from here on wins.
				setKept(withoutLines([row.line]))

				return async () => {
					await setPantryItemLevel({
						data: { id: item.id, level: item.level },
					})
					setKept(withoutLines([row.line]))
				}
			}

			const made = await haveFood({ data: { text: row.line.slice(0, 200) } })

			await client.invalidateQueries({ queryKey: ['pantry'] })
			setKept(withoutLines([row.line]))

			return async () => {
				await Promise.all(
					made.addedIds.map((id) => deletePantryItem({ data: { id } })),
				)
				setKept(withoutLines([row.line]))
			}
		} catch {
			toast.error(`couldn't put ${row.name} in your pantry — try again`)
			setKept(withoutLines([row.line]))

			return undefined
		}
	}

	// In progress, with what's skipped for it: the cook means to make it, and
	// what they skip holds until it's cooked.
	async function plan(
		skipped: string[],
		before: Plan | null,
	): Promise<TakeBack | undefined> {
		try {
			await plans.plan(recipeId, skipped)

			return () => plans.restore(recipeId, before)
		} catch {
			toast.error("couldn't save that — try again")

			return undefined
		}
	}

	// One food left out or wanted after all, whatever else is being skipped: undo
	// changes only this food too.
	async function leaveOut(
		line: string,
		leave: boolean,
	): Promise<TakeBack | undefined> {
		const before = plans.current(recipeId)

		if (!before) return undefined

		const change = async (skipped: boolean, plannedAt?: Date) => {
			const now = plans.current(recipeId)

			// Cooked or dropped since, there's nothing to skip it for.
			if (!now) return
			const rest = now.skipped.filter((other) => other !== line)

			await plans.plan(recipeId, skipped ? [...rest, line] : rest, plannedAt)
		}

		try {
			await change(leave)

			return () => change(!leave, before.plannedAt)
		} catch {
			toast.error("couldn't save that — try again")

			return undefined
		}
	}

	// Said once the writes land, with one undo for all of them.
	function said(message: string, takeBacks: readonly TakeBack[]) {
		undoToast(
			message,
			() =>
				void Promise.all(takeBacks.map((takeBack) => takeBack()))
					.catch(() => {
						toast.error("couldn't undo that — try again")
					})
					.finally(() => void refresh()),
			'recipe-shop',
		)
	}

	const listed = (row: Row) => !!row.onList || sent.has(row.line)

	const home = (row: Row) =>
		!listed(row) && !gone.has(row.line) && (row.home || kept.has(row.line))

	return {
		send,
		out,
		keep,
		plan,
		leaveOut,
		said,
		listed,
		home,
		refresh,
	}
}

// Where each of a recipe's foods stands, and saying otherwise about one of
// them. Each toast takes its change back.
export function useFoodSays(recipeId: string, shop: RecipeShop) {
	const taps = useShopTaps(recipeId)
	const plan = usePlan(recipeId, shop.signedIn)
	const skips = plan.data?.skipped ?? []

	const stateOf = (row: Row) =>
		taps.listed(row)
			? row.onList?.inCart
				? ('carted' as const)
				: ('listed' as const)
			: taps.home(row)
				? ('home' as const)
				: skips.includes(row.line)
					? ('skipped' as const)
					: ('missing' as const)

	// One change at a time for each food: its menu waits while one is saving, and
	// an undo tapped meanwhile takes its turn after it.
	const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set())
	const turns = useRef(new Map<string, Promise<void>>())

	async function alone(row: Row, change: () => Promise<void>) {
		const turn = (turns.current.get(row.line) ?? Promise.resolve()).then(change)
		const landed = turn.catch(() => undefined)

		turns.current.set(row.line, landed)
		setSaving(withLine(row.line))

		try {
			await turn
		} finally {
			if (turns.current.get(row.line) === landed) {
				turns.current.delete(row.line)
				setSaving(withoutLines([row.line]))
			}
		}
	}

	const said = (row: Row, message: string, takeBacks: readonly TakeBack[]) =>
		taps.said(message, [
			() =>
				alone(row, async () => {
					await Promise.all(takeBacks.map((takeBack) => takeBack()))
					await taps.refresh()
				}),
		])

	const have = (row: Row) =>
		alone(row, async () => {
			const takeBack = await taps.keep(row)

			if (takeBack) said(row, `put ${row.name} in your pantry`, [takeBack])
		})

	const ranOut = (row: Row) =>
		alone(row, async () => {
			const takeBack = await taps.out(row)

			if (takeBack) said(row, `you're out of ${row.name}`, [takeBack])
		})

	// Onto the list, and nothing more: whether that starts the recipe is asked.
	const buy = (row: Row) =>
		alone(row, async () => {
			const sent = await taps.send([row])

			if (!sent) return

			// Skipped before, it's wanted after all.
			const wanted = skips.includes(row.line)
				? await taps.leaveOut(row.line, false)
				: undefined

			said(
				row,
				`added ${row.name} to your list`,
				wanted ? [sent, wanted] : [sent],
			)
		})

	// Off the list again, but for what another recipe wants or the cook typed
	// in themselves.
	const unlist = (row: Row) =>
		alone(row, async () => {
			const line = row.onList

			if (!line) return

			const rest = apart(line.text, row.adds)
			const made = line.recipes.some(({ id, made }) => id === recipeId && made)

			const stays = line.recipes.length > 1 || (!made && rest !== undefined)

			try {
				await inTurn(async () => {
					if (stays)
						await leaveGrocery({
							data: { id: line.id, recipeId, text: rest ?? line.text },
						})
					else await deleteGrocery({ data: { id: line.id } })
				})
				toast(`took ${row.name} off your list`)
			} catch {
				toast.error("couldn't update the list — try again")
			}

			await taps.refresh()
		})

	// Made without it: only said of a recipe in progress, and only for this
	// cook of it.
	const skip = (row: Row) =>
		alone(row, async () => {
			const takeBack = await taps.leaveOut(row.line, true)

			if (takeBack) said(row, `leaving out ${row.name}`, [takeBack])
		})

	return {
		stateOf,
		saving: (row: Row) => saving.has(row.line),
		have,
		ranOut,
		buy,
		unlist,
		skip,
		started: !!plan.data,
	}
}

// Add is the pill's alone, before the pantry knows anything.
export type ReadinessState = 'add' | 'missing' | 'listed' | 'ready'

// Where a recipe stands, from what's home and on the list and what's
// skipped for it, as its pill says it.
export function readinessOf(
	rows: RecipeShop['rows'],
	skips: ReadonlySet<string>,
) {
	const listed = rows.filter((row) => row.onList)

	const buying = rows.filter(
		(row) => !row.onList && !row.home && !skips.has(row.line),
	)

	if (buying.length)
		return { state: 'missing' as const, label: `missing ${buying.length}` }

	if (listed.length)
		return { state: 'listed' as const, label: `${listed.length} on your list` }

	return { state: 'ready' as const, label: 'ready' }
}

const noSkips: ReadonlySet<string> = new Set()

// What the cook has changed in the sheet, none of it kept until they save:
// how much to buy, the foods stepped down to none, those said to be out,
// and staples said to be home after all.
type Draft = {
	amounts: Readonly<Record<string, string>>
	none: ReadonlySet<string>
	outs: ReadonlySet<string>
	homes: ReadonlySet<string>
	// What was skipped when the sheet opened, to tell what's new.
	skipped: ReadonlySet<string>
}

const noDraft: Draft = {
	amounts: {},
	none: new Set(),
	outs: new Set(),
	homes: new Set(),
	skipped: new Set(),
}

const sameLines = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
	a.size === b.size && [...a].every((line) => b.has(line))

// How ready a recipe is to cook, and the sheet that changes it: what's to
// buy, what's listed and what's home, as the cook has it so far. Nothing is
// kept until they save. The page and the phone app each draw it their way.
export function useReadiness(recipeId: string, shop: RecipeShop) {
	const [open, setOpen] = useState(false)
	const [pantryOpen, setPantryOpen] = useState(false)
	const [draft, setDraft] = useState(noDraft)
	const taps = useShopTaps(recipeId)
	const plan = usePlan(recipeId, shop.signedIn)

	const skips = useMemo(
		() => (plan.data ? new Set(plan.data.skipped) : noSkips),
		[plan.data],
	)

	const out = (row: Row) => open && draft.outs.has(row.line)
	const homed = (row: Row) => open && draft.homes.has(row.line)
	const listed = shop.rows.filter(taps.listed)

	// What was just said to be home leads, so the cook sees where it went.
	const inPantry = [
		...shop.rows.filter(homed),
		...shop.rows.filter((row) => taps.home(row) && !out(row) && !homed(row)),
	]

	const toBuy = shop.rows.filter(
		(row) => !taps.listed(row) && (!taps.home(row) || out(row)) && !homed(row),
	)

	// Down to none, a food is skipped: in the sheet, as the cook has it so
	// far; closed, as it was last saved.
	const none = (row: Row) =>
		open ? draft.none.has(row.line) : skips.has(row.line)

	const buying = toBuy.filter((row) => !none(row))

	// The pill and the sheet's heading say how things stand as saved, so
	// they hold still while the cook changes things in the sheet.
	const missing = shop.rows.filter(
		(row) => !taps.listed(row) && !taps.home(row) && !skips.has(row.line),
	)

	// With an empty pantry nothing is known to be home, so nothing is said
	// to be missing: the pill only offers to shop for it, in the same sheet.
	// Signed out, the pill still offers to shop, and asks for an account
	// first, since the list is kept by one.
	const asking = shop.signedOut && shop.rows.length > 0

	const state: ReadinessState = asking
		? 'add'
		: missing.length
			? shop.stocked
				? 'missing'
				: 'add'
			: listed.length
				? 'listed'
				: 'ready'

	const known = shop.known && plan.isSuccess
	const shown = known && shop.rows.length > 0

	// Under the heading, the bar counts as the shelf's tiles do: each food
	// once, and a food skipped for this recipe isn't needed, unless it's home
	// or listed after all. With nothing in the pantry, it would say nothing.
	const counted = new Set<string>()

	const needed = shop.rows.filter((row) => {
		const food = foodKey(row.line)

		if (counted.has(food)) return false

		// Skipped here, another row may still ask for it.
		const needs = taps.listed(row) || taps.home(row) || !skips.has(row.line)

		if (needs) counted.add(food)

		return needs
	})

	const ready: ReadyCount | undefined =
		shown && shop.stocked && needed.length
			? {
					home: needed.filter(taps.home).length,
					listed: needed.filter(taps.listed).length,
					total: needed.length,
				}
			: undefined

	const amount = (row: Row) => draft.amounts[row.line] ?? row.adds

	const changed =
		open &&
		(draft.outs.size > 0 ||
			draft.homes.size > 0 ||
			!sameLines(draft.none, draft.skipped) ||
			toBuy.some((row) => amount(row) !== row.adds))

	function openSheet() {
		const skipped = new Set(
			toBuy.filter((row) => skips.has(row.line)).map((row) => row.line),
		)

		setDraft({ ...noDraft, none: skipped, skipped })
		// Ready, the pantry's foods are all there is to show.
		setPantryOpen(state === 'ready')
		setOpen(true)
	}

	const label =
		state === 'add'
			? 'add to list'
			: state === 'missing'
				? `missing ${missing.length}`
				: state === 'listed'
					? `${listed.length} on your list`
					: 'ready'

	// Less to buy, down to none, which skips it; more, from none, puts it
	// back as it was. One just said to be out here goes home again instead:
	// none to buy of what you just ran out of is a slip, taken back.
	function step(row: Row, by: 1 | -1) {
		const line = row.line

		if (draft.none.has(line)) {
			if (by === 1)
				setDraft((now) => ({ ...now, none: withoutLines([line])(now.none) }))

			return
		}

		const said = withAmountSaid(amount(row))
		const next = stepShopping(said, by)

		if (next !== said)
			setDraft((now) => ({
				...now,
				amounts: { ...now.amounts, [line]: next },
			}))
		else if (by === -1)
			setDraft((now) =>
				now.outs.has(line)
					? { ...now, outs: withoutLines([line])(now.outs) }
					: { ...now, none: withLine(line)(now.none) },
			)
	}

	// A skipped staple said to be home after all: into the pantry group, and
	// on save into the pantry, so recipes stop asking for it.
	function homeAfterAll(row: Row) {
		setDraft((now) => ({
			...now,
			none: withoutLines([row.line])(now.none),
			homes: withLine(row.line)(now.homes),
		}))
		setPantryOpen(true)
	}

	// Out after all. One just said to be home goes back to buy: a slip, taken
	// back.
	function ranOut(row: Row) {
		setDraft((now) =>
			now.homes.has(row.line)
				? { ...now, homes: withoutLines([row.line])(now.homes) }
				: { ...now, outs: withLine(row.line)(now.outs) },
		)
	}

	const outs = shop.rows.filter(out)
	const homes = shop.rows.filter(homed)
	const skipped = toBuy.filter((row) => draft.none.has(row.line))

	// Everything at once: the list, the pantry, and what's skipped for this
	// recipe from now on. A skip never touches the pantry: what's kept is
	// said on the pantry's own page, so the meal's cilantro never lingers.
	// One undo takes all of it back.
	async function save() {
		const toBuyLines = new Set(toBuy.map((row) => row.line))
		const before = plan.data ?? null
		const newlySkipped = skipped.filter((row) => !draft.skipped.has(row.line))

		setOpen(false)

		const takeBacks = await Promise.all([
			taps.send(buying.map((row) => ({ ...row, adds: amount(row) }))),
			...outs.map(taps.out),
			...homes.map(taps.keep),
			taps.plan(
				[
					...[...skips].filter((line) => !toBuyLines.has(line)),
					...skipped.map((row) => row.line),
				],
				before,
			),
		])

		// A write that failed has said so; what did land can still be undone.
		const landed = takeBacks.flatMap((takeBack) => (takeBack ? [takeBack] : []))

		if (!landed.length) return

		const message = buying.length
			? `added ${count(buying.length, 'food', 'foods')} to your list`
			: homes.length === 1
				? `put ${homes[0]?.name ?? 'it'} in your pantry`
				: homes.length
					? `put ${homes.length} foods in your pantry`
					: newlySkipped.length === 1
						? `skipped ${newlySkipped[0]?.name ?? 'it'}`
						: newlySkipped.length
							? `skipped ${newlySkipped.length} foods`
							: undefined

		if (!message) return

		taps.said(message, landed)
	}

	// What's missing goes on the list as the recipe asks, with no sheet in
	// between, and the recipe is in progress. Says whether both got there.
	async function addMissing() {
		const adding = missing.length

		const takeBacks = await Promise.all([
			taps.send(missing),
			taps.plan([...skips], plan.data ?? null),
		])

		const landed = takeBacks.flatMap((takeBack) => (takeBack ? [takeBack] : []))
		const [added, started] = takeBacks

		if (added && adding)
			taps.said(`added ${count(adding, 'food', 'foods')} to your list`, landed)

		return !!added && !!started
	}

	return {
		addMissing,
		known,
		missing,
		// On the list and still to pick up, rather than in the cart already.
		waiting: listed.filter((row) => !row.onList?.inCart),
		open,
		openSheet,
		close: () => setOpen(false),
		state,
		label,
		shown,
		asking,
		ready,
		toBuy,
		listed,
		inPantry,
		buying,
		amount,
		none,
		changed,
		pantryOpen,
		setPantryOpen,
		step,
		ranOut,
		homeAfterAll,
		save,
	}
}
