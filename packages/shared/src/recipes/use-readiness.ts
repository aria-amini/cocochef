import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { listInProgress } from '@/lib/cooking/server'
import {
	addGroceries,
	deleteGrocery,
	joinGrocery,
	leaveGrocery,
	restoreCart,
	setGroceryChecked,
} from '@/lib/groceries/server'
import {
	deletePantryItem,
	haveFood,
	keepPantryItem,
	restorePantryItem,
	setPantryItemLevel,
} from '@/lib/pantry/server'

import {
	type Plan,
	planKey,
	plansKey,
	usePlan,
	usePlanWrites,
} from '../cooking/use-plans'
import { groceryCountKey, showAdded } from '../groceries/added'
import { enoughFor, stepShopping } from '../groceries/amounts'
import { inTurn, kitchenChanged } from '../groceries/in-turn'
import { beforeKept } from '../pantry/before-kept'
import { foodKey, type Readiness as ReadyCount } from '../pantry/readiness'
import { undoToast } from '../utils/undo-toast'
import {
	type RecipeShop,
	together,
	wantedBy,
	withAmountSaid,
} from './use-recipe-shop'

type Row = RecipeShop['rows'][number]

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
// failed or left nothing to take back.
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

	const refresh = () => {
		kitchenChanged()

		return Promise.all([
			client.invalidateQueries({ queryKey: ['groceries'] }),
			client.invalidateQueries({ queryKey: groceryCountKey }),
			client.invalidateQueries({ queryKey: ['pantry'] }),
		])
	}

	// Every food goes on the list in the amount the recipe needs. One already
	// there for another recipe stays one line, with this recipe's share added.
	async function send(
		rows: readonly (Row & { picked?: boolean })[],
	): Promise<TakeBack | undefined> {
		if (!rows.length) return async () => {}

		const lines = rows.map((row) => row.line)

		setSent((now) => new Set([...now, ...lines]))

		// Named here, so undo knows which lines to take off.
		const fresh = rows.flatMap((row) =>
			row.elsewhere ? [] : [{ id: crypto.randomUUID(), text: row.adds }],
		)

		const sharing = rows.filter((row) => row.elsewhere)

		try {
			let shared: { id: string; text: string; next: string }[] = []

			// Read in turn too, so what waits for the list waits for all of this.
			await inTurn(async () => {
				// What the other recipes ask of a food says whether one of it is enough.
				const inProgress = sharing.length
					? await client.fetchQuery({
							queryKey: [...plansKey, 'in-progress'],
							queryFn: () => listInProgress(),
						})
					: []

				// Two of its foods can be on one line, so each adds to what the last
				// left there.
				const lines = new Map<
					string,
					{ id: string; text: string; next: string; asks: string[] }
				>()

				for (const row of sharing) {
					const onList = row.elsewhere

					if (!onList) continue

					const { next, asks } = lines.get(onList.id) ?? {
						next: onList.text,
						asks: [],
					}

					const wanted = wantedBy(row.line, onList.recipes, inProgress)

					// An amount the cook picked goes on in full.
					const text =
						wanted && !row.picked
							? enoughFor(next, [...wanted, ...asks], row.asks)
							: undefined

					lines.set(onList.id, {
						id: onList.id,
						text: onList.text,
						next: text ?? together(next, row.adds),
						asks: row.picked ? asks : [...asks, ...row.asks],
					})
				}

				shared = [...lines.values()]

				if (fresh.length)
					await addGroceries({
						data: fresh.map((line) => ({
							id: line.id,
							text: line.text.slice(0, 200),
							recipeIds: [recipeId],
						})),
					})

				for (const line of shared)
					await joinGrocery({
						data: {
							id: line.id,
							recipeIds: [recipeId],
							text: line.next.slice(0, 200),
						},
					})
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
			// Some may have landed, and trying again mustn't add them twice.
			await refresh()

			return undefined
		} finally {
			setSent(withoutLines(lines))
		}
	}

	// Run out: the pantry keeps the food, marked out, even one it was only taken
	// to have.
	async function out(row: Row): Promise<TakeBack | undefined> {
		setGone(withLine(row.line))

		try {
			const item = row.item

			// One kept too long to show is there still, and is said to be out too.
			const { addedIds: made, restockedIds: found } = item
				? { addedIds: [], restockedIds: [item.id] }
				: await haveFood({ data: { text: row.line.slice(0, 200) } })

			await Promise.all(
				[...made, ...found].map((id) =>
					setPantryItemLevel({ data: { id, level: 'out' } }),
				),
			)
			await client.invalidateQueries({ queryKey: ['pantry'] })
			// Read again, the pantry says it: what it says from here on wins.
			setGone(withoutLines([row.line]))

			// Home again as it was, with its count and the day it was bought.
			return async () => {
				if (item)
					await restorePantryItem({
						data: { ...item, spriteKey: item.spriteKey ?? undefined },
					})
				else
					await Promise.all([
						...made.map((id) => deletePantryItem({ data: { id } })),
						...found.map((id) =>
							setPantryItemLevel({ data: { id, level: 'plenty' } }),
						),
					])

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
				// Past its days, it's still there but no fresher.
				const aged = item.stale && item.spoils && item.level !== 'out'

				const now = aged
					? await keepPantryItem({ data: { id: item.id } })
					: await setPantryItemLevel({
							data: { id: item.id, level: 'plenty' },
						})

				await client.invalidateQueries({ queryKey: ['pantry'] })
				// Read again, the pantry says it: what it says from here on wins.
				setKept(withoutLines([row.line]))

				// As it was, with its count and the day it was bought.
				return async () => {
					if (now)
						await restorePantryItem({
							data: {
								...item,
								...beforeKept(item, now, !aged),
								spriteKey: item.spriteKey ?? undefined,
								over: now.confirmedAt,
							},
						})
					setKept(withoutLines([row.line]))
				}
			}

			const made = await haveFood({ data: { text: row.line.slice(0, 200) } })

			await client.invalidateQueries({ queryKey: ['pantry'] })
			setKept(withoutLines([row.line]))

			// Kept there all along, too old to show: nothing new to take out again.
			if (!made.addedIds.length) return undefined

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
		)
	}

	const listed = (row: Row) => !!row.onList || sent.has(row.line)

	const home = (row: Row) =>
		!listed(row) &&
		!gone.has(row.line) &&
		(row.home || !!row.carted || kept.has(row.line))

	return { send, out, keep, plan, said, listed, home, refresh }
}

// Which of a recipe's foods the cook has. They say so, and nothing else: food goes
// on the grocery list by the button that adds it. One already on the list is ticked
// there too.
export function useFoodMarks(recipeId: string, shop: RecipeShop) {
	const client = useQueryClient()
	const taps = useShopTaps(recipeId)
	const plan = usePlan(recipeId, shop.signedIn)

	// As just tapped, until the list and the pantry say so too.
	const [tapped, setTapped] = useState<ReadonlyMap<string, boolean>>(
		() => new Map(),
	)

	// How to take back what was last said of each food here, so a slip leaves the
	// pantry as it was, and which way it went. One only taken to be home before is
	// no answer to go back to.
	const slips = useRef(
		new Map<string, { have: boolean; undo: TakeBack; assumed: boolean }>(),
	)

	// Just left out of the recipe, or wanted again, until the plan says so too.
	const [skips, setSkips] = useState<ReadonlyMap<string, boolean>>(
		() => new Map(),
	)

	const isSkipped = (row: Row) =>
		skips.get(row.line) ?? !!plan.data?.skipped.includes(row.line)

	const here = (row: Row) =>
		tapped.get(row.line) ?? (row.onList ? row.onList.inCart : taps.home(row))

	async function save(row: Row, have: boolean) {
		// In a cart or on its way to one, the list keeps it.
		const line = row.onList ?? row.carted

		if (line) {
			const { id } = line

			await inTurn(() => setGroceryChecked({ data: { id, checked: have } }))

			return
		}

		const slip = slips.current.get(row.line)
		slips.current.delete(row.line)

		// Changed in the sheet since, the same said again is its own.
		const back = slip && slip.have !== have ? slip : undefined

		if (back) {
			await back.undo()

			if (!back.assumed) return
		}

		const assumed = back?.assumed ?? row.assumed
		// Taken back, the pantry has nothing of one it was only taken to have.
		const now = back ? { ...row, item: undefined } : row
		const undo = await (have ? taps.keep(now) : taps.out(now))

		// Food the pantry kept too long to trust goes back to out, not to that.
		if (undo && !(have && now.item))
			slips.current.set(row.line, { have, undo, assumed })
	}

	async function mark(row: Row, have: boolean) {
		// One change at a time for each food.
		if (tapped.has(row.line)) return

		if (have === here(row) && !(have && row.assumed)) return

		setTapped((now) => new Map(now).set(row.line, have))

		try {
			await save(row, have)

			// Had after all, it's used too.
			if (have && isSkipped(row)) await setSkipped(row, false)
		} catch {
			toast.error("couldn't save that — try again")
		}

		await Promise.all([
			taps.refresh(),
			// Food ticked for a recipe can put it in progress.
			client.invalidateQueries({ queryKey: plansKey }),
		])
		setTapped((now) => {
			const rest = new Map(now)
			rest.delete(row.line)

			return rest
		})
	}

	// Left out of the recipe, or not. Each goes on top of the last, as a plan is
	// saved whole and two foods can be left out at once. Hands back how to undo it,
	// which leaves the rest as they are.
	const lastSkip = useRef<Promise<unknown>>(Promise.resolve())

	function setSkipped(row: Row, skip: boolean): Promise<TakeBack | undefined> {
		const saving = lastSkip.current.then(async () => {
			const before = client.getQueryData<Plan | null>(planKey(recipeId))

			if (!before) return undefined

			const rest = before.skipped.filter((line) => line !== row.line)

			const saved = await taps.plan(skip ? [...rest, row.line] : rest, before)

			return (
				saved &&
				(async () => {
					await setSkipped(row, !skip)
				})
			)
		})

		lastSkip.current = saving.catch(() => undefined)

		return saving
	}

	// Each change shows at once, one at a time for each food.
	async function changeSkip(
		row: Row,
		skip: boolean,
		change: () => Promise<void>,
	) {
		if (skips.has(row.line)) return

		setSkips((now) => new Map(now).set(row.line, skip))

		try {
			await change()
		} catch {
			toast.error("couldn't save that — try again")
		}

		await taps.refresh()
		setSkips((now) => {
			const rest = new Map(now)
			rest.delete(row.line)

			return rest
		})
	}

	// Not used this time: off the list, if it's still to buy, and not asked for
	// again. A line another recipe wants too stays for that one. Undo puts it back
	// as it was.
	const leaveOut = (row: Row) =>
		changeSkip(row, true, async () => {
			const was = row.onList?.inCart ? undefined : row.onList

			if (was)
				await inTurn(async () => {
					if (wantedElsewhere(was))
						await leaveGrocery({
							data: { id: was.id, recipeId, text: was.text },
						})
					else await deleteGrocery({ data: { id: was.id } })
				})

			const unskip = await setSkipped(row, true)

			// Not left out, so it's still to buy.
			if (!unskip) {
				if (was) await inTurn(() => putBack(was))

				return
			}

			undoToast(
				`not using ${row.name}`,
				() =>
					void (async () => {
						if (was) await inTurn(() => putBack(was))
						await unskip()
					})()
						.catch(() => toast.error("couldn't undo that — try again"))
						.finally(() => void taps.refresh()),
			)
		})

	const wantedElsewhere = (line: NonNullable<Row['onList']>) =>
		line.recipes.some((recipe) => recipe.id !== recipeId)

	async function putBack(line: NonNullable<Row['onList']>) {
		const { id, text, brand, recipes, createdAt } = line

		if (wantedElsewhere(line)) {
			await joinGrocery({ data: { id, recipeIds: [recipeId], text } })

			return
		}

		await restoreCart({
			data: {
				lines: [
					{
						id,
						text,
						brand,
						recipes: recipes.map((recipe) => recipe.id),
						madeFor: recipes.flatMap((recipe) =>
							recipe.made ? [recipe.id] : [],
						),
						checkedAt: null,
						createdAt: new Date(createdAt).toISOString(),
					},
				],
				topped: [],
				made: [],
			},
		})
	}

	// Used after all: back with the rest, and on the list while they're being
	// bought.
	const useAfterAll = (row: Row, buying: boolean) =>
		changeSkip(row, false, async () => {
			// Undoing that it was left out would list it twice.
			toast.dismiss('undo')

			if (!buying || row.home || row.onList || (await taps.send([row])))
				await setSkipped(row, false)
		})

	// Two lines of one food are each their own, but a line the shop left out as a
	// repeat goes by the food's. Nothing is known with no account to know it.
	const foods = new Map(
		shop.known
			? [
					...shop.rows.map((row) => [foodKey(row.line), row] as const),
					...shop.rows.map((row) => [row.line, row] as const),
				]
			: [],
	)

	const find = (line: string) => foods.get(line) ?? foods.get(foodKey(line))

	// How each food stands, in the one word its line says.
	const standing = (row: Row) => {
		if (here(row))
			return row.assumed && !tapped.has(row.line) ? 'staple' : 'have'

		if (isSkipped(row)) return 'skipped'

		return row.onList ? 'listed' : 'need'
	}

	return { find, standing, mark, isSkipped, leaveOut, useAfterAll }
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
		(row) => !row.onList && !row.home && !row.carted && !skips.has(row.line),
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
	const plans = usePlanWrites()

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
		...shop.rows.filter(
			(row) => taps.home(row) && !row.carted && !out(row) && !homed(row),
		),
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
			taps.send(
				buying.map((row) => ({
					...row,
					adds: amount(row),
					picked: amount(row) !== row.adds,
				})),
			),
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

		// The list comes first, and says for itself when it failed.
		const added = takeBacks[0] && buying.length

		const message = added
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

	// Cooking it now, whatever's missing.
	async function start() {
		try {
			await plans.start(recipeId)
		} catch {
			toast.error("couldn't save that — try again")
		}
	}

	// Not happening: off home, with its groceries and any steps ticked. Undo
	// brings back all but the steps.
	async function stop() {
		const before = plan.data

		try {
			const groceries = await plans.remove(recipeId)

			if (!before) return

			undoToast(
				groceries?.lines.length
					? 'stopped, and took its groceries off'
					: 'stopped cooking',
				() =>
					void plans
						.putBack(recipeId, before, groceries)
						.catch(() => toast.error("couldn't undo that — try again")),
			)
		} catch {
			toast.error("couldn't save that — try again")
		}
	}

	return {
		known,
		started: !!plan.data,
		start,
		stop,
		missing,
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
