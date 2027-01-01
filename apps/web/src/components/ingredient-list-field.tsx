import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import {
	type Block,
	blocksOf,
	gatherBlock,
	moveAfter,
	moveBlock,
	moveBlockTo,
	moveIntoBlock,
} from '@cocochef/shared/recipes/blocks'
import {
	settledAmount,
	splitIngredientAmount,
} from '@cocochef/shared/recipes/ingredient-line'
import {
	addLines,
	type Caret,
	type Edited,
	type IngredientRow as Row,
	isBlank,
	isHeading,
	joinRow,
	lineOf,
	mainSection,
	newHeading,
	newRow,
	orBlank,
	pasteRows,
	settleTyped,
	splitRow,
	toRows,
} from '@cocochef/shared/recipes/ingredient-rows'
import { lineCompletion } from '@cocochef/shared/recipes/line-completion'
import type { IngredientCategories } from '@cocochef/shared/recipes/model'
import { pastedIngredients } from '@cocochef/shared/recipes/paste'
import {
	useAmountGuesses,
	useRegroupOffer,
	useSectionLines,
	useSectionName,
} from '@cocochef/shared/recipes/use-ingredient-help'
import {
	ArrowDownIcon,
	ArrowUpIcon,
	ArrowUUpLeftIcon,
	CheckIcon,
	FolderSimpleIcon,
	Plus,
	SparkleIcon,
	TrashIcon,
	WarningCircleIcon,
	X,
} from '@phosphor-icons/react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { AmountBar } from '@/components/amount-bar'
import {
	foldSummary,
	handleClassName,
	handleSlotClassName,
	ListAddRow,
	ListHeader,
	listRowClassName,
	RowAction,
} from '@/components/arrange-list'
import { IngredientCombobox } from '@/components/ingredient-combobox'
import { IngredientLineView } from '@/components/ingredient-line-view'
import { IngredientSuggestions } from '@/components/ingredient-suggestions'
import { PantrySprite } from '@/components/pantry-sprite'
import { RecipeMenu } from '@/components/recipe-menu'
import {
	type Placing,
	SortableList,
	SortableRow,
} from '@/components/sortable-list'
import { Button } from '@/components/ui/button'
import { placeholderClassName } from '@/components/ui/input'
import { cn } from '@/lib/utils/ui'

// Whether a field's caret is on its first or last visual line, where the up
// and down arrows leave for the row above or below.
function caretAtEdge(
	field: HTMLInputElement | HTMLTextAreaElement,
	up: boolean,
) {
	const at = field.selectionStart ?? 0

	if (field.selectionEnd !== at) return false

	if (up ? at === 0 : at === field.value.length) return true

	const style = getComputedStyle(field)
	const line = Number.parseFloat(style.lineHeight) || 24

	const padding =
		Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)

	return field.scrollHeight - padding < line * 1.5
}

// The box a row scrolls in: the nearest one that scrolls, or the page.
function scrollerOf(node: HTMLElement): Element {
	for (let at = node.parentElement; at; at = at.parentElement) {
		const { overflowY } = getComputedStyle(at)

		if (/auto|scroll/.test(overflowY) && at.scrollHeight > at.clientHeight)
			return at
	}

	return document.scrollingElement ?? document.documentElement
}

const ease = 'cubic-bezier(0.2, 0, 0, 1)'

// Lets each row glide from where it stood, kept in `from`, to where it stands.
// Rows new to the list drop in; moved rows glow for a moment when `glow`.
// `quick` is for the cards folding and opening around a drag: short, and
// all at once, since the cook is mid-gesture.
function glide(
	list: HTMLElement,
	from: Map<string, number>,
	glow: boolean,
	quick = false,
) {
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

	const eggplant = getComputedStyle(list).getPropertyValue('--kitchen-eggplant')
	const tint = `color-mix(in oklab, ${eggplant} 16%, transparent)`

	for (const [at, row] of list
		.querySelectorAll<HTMLElement>('[data-row-id]')
		.entries()) {
		const was = from.get(row.dataset.rowId ?? '')

		// Motion still running would be measured as the row's place.
		for (const animation of row.getAnimations()) animation.cancel()

		if (was === undefined) {
			row.animate(
				[
					{ opacity: 0, transform: 'translateY(-6px)' },
					{ opacity: 1, transform: 'none' },
				],
				{
					duration: quick ? 220 : 450,
					delay: quick ? 60 : 120 + at * 12,
					easing: ease,
					fill: 'backwards',
				},
			)
			continue
		}

		const by = was - row.getBoundingClientRect().top

		if (Math.abs(by) < 2) continue
		row.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], {
			duration: quick ? 260 : 500,
			delay: quick ? 0 : at * 14,
			easing: ease,
			fill: 'backwards',
		})

		if (glow)
			row.animate(
				[
					{ backgroundColor: tint },
					{ backgroundColor: tint, offset: 0.35 },
					{ backgroundColor: 'transparent' },
				],
				{ duration: 1600, easing: ease },
			)
	}
}

// The ingredients, written like a note: one line each, amount and food
// together, set out as a printed card until the cook taps in. Enter splits a
// line at the caret, and a line ending in a colon becomes the name of a group.
// Backspace at a line's start joins it to the line above, or turns a group's
// name back into a line. A line moves by the dots beside it. When the steps
// suggest a better grouping, one offer shows it right in the list, to keep or
// put back. Each row submits as one `ingredient` field; read the rows with
// `getAll`.
export function IngredientListField({
	defaultValue = [],
	defaultCategories,
	title,
	steps = [],
	onCountChange,
	onUnnamedChange,
	flagUnnamed = false,
}: {
	defaultValue?: string[] | undefined
	defaultCategories?: IngredientCategories | undefined
	// The recipe's name, which suggests sections to fill in; none without it.
	title?: string | undefined
	// The recipe's steps, which a better grouping comes from.
	steps?: string[] | undefined
	onCountChange?: (count: number) => void
	// How many sections have lines but no name, which keeps the recipe from
	// saving; once saving was tried, `flagUnnamed` marks each of them.
	onUnnamedChange?: (count: number) => void
	flagUnnamed?: boolean
}) {
	const [rows, setRows] = useState(() =>
		orBlank(toRows(defaultValue, defaultCategories)),
	)

	// The grouping on offer, while it is rows in place of the list.
	// A grouping taken from the offer, with the list as it was, to undo it.
	const [applied, setApplied] = useState<{
		before: Row[]
		after: Row[]
		groups: number
	}>()

	const [declined, setDeclined] = useState(false)
	const [folded, setFolded] = useState(false)
	// A section picked up by its name. While it is carried the cards fold to
	// their names, so they move as whole cards and drop only between cards.
	const [carrying, setCarrying] = useState<string>()
	// The card with no name moves and renames like any other: it takes this
	// id as its name's when it gets one, so a drag that names it keeps hold.
	const [looseId, setLooseId] = useState(() => crypto.randomUUID())
	// Where the carried section's name stood before the cards folded or
	// unfolded, to keep it under the finger.
	const anchor = useRef<{ id: string; top: number }>(undefined)
	// The line being worked on, whose amount bar shows under it.
	const [inUse, setInUse] = useState<string>()
	// A line picked up, and the row its gap is under: the top of the first
	// card when under none. The gap is as tall as the line was.
	const [gap, setGap] = useState<Gap>()
	const gapNow = useRef<Gap>(undefined)
	// Lines are being picked, from the header or by their pictures.
	const [selecting, setSelecting] = useState(false)
	// Lines picked to move to a section together, or remove.
	const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
	// Sections named here, which suggest their lines.
	const [named, setNamed] = useState<ReadonlySet<string>>(() => new Set())
	const sheet = useRef<HTMLDivElement>(null)

	// Where each row stood before the list was swapped, to glide from.
	const glideFrom = useRef<{
		tops: Map<string, number>
		glow: boolean
		quick?: boolean
	}>(undefined)

	const fields = useRef(
		new Map<string, HTMLInputElement | HTMLTextAreaElement>(),
	)

	// Where the caret goes once the rows have changed.
	const caret = useRef<Caret>(undefined)

	// The lines, and the first card's id, as they were before the card took a
	// name to be carried, put back if it is set down without moving, so its
	// handle keeps the focus.
	const beforeNaming = useRef<{ rows: Row[]; id: typeof looseId }>(undefined)

	useLayoutEffect(() => {
		const target = caret.current

		if (!target) return
		caret.current = undefined
		const field = fields.current.get(target.id)
		field?.focus()
		field?.setSelectionRange(target.at, target.at)
	}, [rows])

	// After the list changes or the cards fold or open: first the page scrolls
	// by as much as a carried name moved, so it stays under the finger, then
	// the rows glide from where they stood, so the change is seen, not jumped.
	useLayoutEffect(() => {
		const held = anchor.current
		anchor.current = undefined

		const band = held
			? sheet.current?.querySelector<HTMLElement>(`[data-row-id="${held.id}"]`)
			: undefined

		if (held && band) {
			const shift = band.getBoundingClientRect().top - held.top

			if (shift) {
				scrollerOf(band).scrollBy({ top: shift, behavior: 'instant' })

				// The places noted before were measured before the scroll.
				for (const [id, top] of glideFrom.current?.tops ?? [])
					glideFrom.current?.tops.set(id, top - shift)
			}
		}

		const from = glideFrom.current

		if (!from || !sheet.current) return
		glideFrom.current = undefined
		glide(sheet.current, from.tops, from.glow, from.quick)
	}, [rows, carrying, gap])

	function hold(id: string) {
		const band = sheet.current?.querySelector<HTMLElement>(
			`[data-row-id="${id}"]`,
		)

		if (band) anchor.current = { id, top: band.getBoundingClientRect().top }
	}

	useEffect(() => {
		onCountChange?.(
			rows.filter((row) => !row.heading && row.text.trim()).length,
		)
	}, [rows, onCountChange])

	// A section with lines needs a name, or its lines would be saved into the
	// section above. One with no lines just goes.
	const needsName = (row: Row) =>
		Boolean(row.heading) &&
		!row.text.trim() &&
		blocksOf(rows, isHeading).some(
			(block) =>
				block.head === row && block.rows.some((line) => !isBlank(line)),
		)

	const unnamed = rows.filter(needsName).length

	useEffect(() => {
		onUnnamedChange?.(unnamed)
	}, [unnamed, onUnnamedChange])

	const fieldRef =
		(id: string) => (node: HTMLInputElement | HTMLTextAreaElement | null) => {
			if (node) fields.current.set(id, node)
			else fields.current.delete(id)
		}

	const change = (next: (current: Row[]) => Row[]) =>
		setRows((current) => orBlank(next(current)))

	function update(id: string, patch: Partial<Row>) {
		change((current) =>
			current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
		)
	}

	// A new line at the end of a card, with the caret in it. A card already
	// ending in a blank line types into that one.
	function addTo(block: Block<Row>) {
		const last = block.rows.at(-1)

		if (last && isBlank(last)) {
			fields.current.get(last.id)?.focus()

			return
		}

		const end = last ?? block.head
		const added = newRow()
		caret.current = { id: added.id, at: 0 }
		change((current) => {
			const at = end ? current.indexOf(end) + 1 : current.length

			return [...current.slice(0, at), added, ...current.slice(at)]
		})
	}

	// An empty card at the end, its name to be written first.
	function addSection() {
		const head = newHeading()
		caret.current = { id: head.id, at: 0 }
		setNamed((current) => new Set(current).add(head.id))
		change((current) => [...current.filter((row) => !isBlank(row)), head])
	}

	function write(row: Row, text: string) {
		const at = fields.current.get(row.id)?.selectionStart ?? text.length
		const settled = settleTyped(text, at)

		if (settled.at !== undefined) caret.current = { id: row.id, at: settled.at }
		update(row.id, { text: settled.text })
	}

	// A line changed from the amount bar, the caret kept as far from the end as
	// it was, so it stays in the food while the amount changes.
	function adjust(row: Row, next: string) {
		const field = fields.current.get(row.id)
		const fromEnd = row.text.length - (field?.selectionStart ?? row.text.length)

		caret.current = { id: row.id, at: Math.max(0, next.length - fromEnd) }
		update(row.id, { text: next })
	}

	function remove(id: string) {
		change((current) => current.filter((row) => row.id !== id))
	}

	// A line left blank goes when the cook moves on, unless it is all there is.
	function leave(row: Row) {
		if (isBlank(row))
			window.setTimeout(() => {
				setRows((current) =>
					current.length > 1 &&
					current.some(
						(candidate) => candidate.id === row.id && isBlank(candidate),
					) &&
					document.activeElement !== fields.current.get(row.id)
						? current.filter((candidate) => candidate.id !== row.id)
						: current,
				)
			})
	}

	function pick(id: string) {
		setPicked((current) => {
			const next = new Set(current)

			if (!next.delete(id)) next.add(id)

			return next
		})
	}

	function stopPicking() {
		setPicked(new Set())
		setSelecting(false)
	}

	function movePickedTo(head: Row | undefined) {
		const chosen = new Set(rows.filter((row) => picked.has(row.id)))

		glideNext(true)
		change((current) => moveIntoBlock(current, isHeading, chosen, head))
		stopPicking()
	}

	// The picked lines become a section of their own, named next.
	function makeSection() {
		const head = newHeading()
		const chosen = new Set(rows.filter((row) => picked.has(row.id)))

		caret.current = { id: head.id, at: 0 }
		setNamed((current) => new Set(current).add(head.id))
		change((current) => gatherBlock(current, isHeading, chosen, head))
		stopPicking()
	}

	function removePicked() {
		change((current) => current.filter((row) => !picked.has(row.id)))
		stopPicking()
	}

	// Shows an edit's rows, with the caret where it left it.
	function edit(edited: Edited | undefined) {
		if (!edited) return
		caret.current = edited.caret
		change(() => edited.rows)
	}

	function handleKey(
		event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
		row: Row,
	) {
		if (event.nativeEvent.isComposing) return

		const field = event.currentTarget
		const start = field.selectionStart ?? 0
		const end = field.selectionEnd ?? start
		const index = rows.indexOf(row)

		if (event.key === 'Enter') {
			event.preventDefault()
			edit(splitRow(rows, row, start, end))
		} else if (event.key === 'Backspace' && start === 0 && end === 0) {
			const joined = joinRow(rows, row)

			if (!joined) return
			event.preventDefault()
			edit(joined)
		} else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
			const up = event.key === 'ArrowUp'
			const next = rows[index + (up ? -1 : 1)]
			const target = next && fields.current.get(next.id)

			if (!target || !caretAtEdge(field, up)) return
			event.preventDefault()
			target.focus()
			const at = up ? target.value.length : Math.min(start, target.value.length)
			target.setSelectionRange(at, at)
		}
	}

	function paste(event: React.ClipboardEvent<HTMLTextAreaElement>, row: Row) {
		const pasted = pasteRows(
			rows,
			row,
			pastedIngredients(event.clipboardData.getData('text')),
		)

		if (!pasted) return
		event.preventDefault()
		edit(pasted)
	}

	function describe(id: string) {
		if (id === looseId) return mainSection

		const index = rows.findIndex((row) => row.id === id)
		const row = rows[index]
		const what = row?.heading ? 'group' : 'ingredient'

		return [`${what} ${index + 1}`, row?.text.trim()].filter(Boolean).join(', ')
	}

	const lines = rows.map(lineOf).filter(Boolean)
	// The grouping just taken, while the list is still as it left it.
	const taken = applied?.after === rows ? applied : undefined

	const offer = useRegroupOffer(rows, steps, !declined && !taken)
	const guessOf = useAmountGuesses(rows, title)

	// A guessed amount sits in the amount column, faint and dashed, and is
	// the line's own amount once tapped.
	const guessFor = (row: Row) => {
		const amount = guessOf(row)

		if (!amount) return undefined

		return (
			<button
				type="button"
				aria-label={`Use ${amount} for ${row.text.trim()}`}
				onPointerDown={(event) => event.preventDefault()}
				onClick={() => update(row.id, { text: `${amount} ${row.text.trim()}` })}
				className="border-foreground/30 text-muted-foreground hover:text-foreground hover:border-foreground/60 relative z-10 -my-0.5 rounded-md border border-dashed px-1.5 text-sm font-semibold whitespace-nowrap transition-colors"
			>
				{amount}
			</button>
		)
	}

	// Notes where each row stands, then swaps the list for `next`.
	// Rows move to their new places from where they stood; taking a grouping
	// also lights the rows that moved.
	function glideNext(glow: boolean, quick = false) {
		const tops = new Map<string, number>()

		for (const row of sheet.current?.querySelectorAll<HTMLElement>(
			'[data-row-id]',
		) ?? [])
			tops.set(row.dataset.rowId ?? '', row.getBoundingClientRect().top)

		glideFrom.current = { tops, glow, quick }
	}

	// Taking the offer regroups the list at once; undo puts it back as it was,
	// and the offer stands again, so the two can be compared.
	function apply(next: Row[]) {
		glideNext(true)
		setApplied({
			before: rows,
			after: next,
			groups: next.filter(isHeading).length,
		})
		change(() => next)
	}

	function undo() {
		if (!taken) return
		glideNext(false)
		setApplied(undefined)
		change(() => taken.before)
	}

	const field = (row: Row, index: number) =>
		row.heading ? (
			<input
				ref={fieldRef(row.id)}
				value={row.text}
				aria-label={`Section name ${index + 1}`}
				data-needs-name={needsName(row) || undefined}
				aria-invalid={(flagUnnamed && needsName(row)) || undefined}
				aria-describedby={
					flagUnnamed && needsName(row) ? `section-name-${row.id}` : undefined
				}
				size={1}
				placeholder="name it, like spice blend"
				enterKeyHint="next"
				onChange={(event) => update(row.id, { text: event.target.value })}
				onKeyDown={(event) => handleKey(event, row)}
				className={cn(
					'w-full min-w-0 bg-transparent px-3 py-2.5 text-base font-bold outline-none',
					placeholderClassName,
				)}
			/>
		) : (
			<IngredientCombobox
				bare
				required={false}
				name="ingredient-line"
				label={`Ingredient ${index + 1}`}
				placeholder={isBlank(row) ? '2 tbsp miso' : ''}
				maxLength={500}
				completion={lineCompletion}
				// Ingredient text reads the same here as on the recipe and the
				// grocery list; the amount mark behind it matches.
				inputClassName="font-normal"
				value={row.text}
				onChange={(text) => write(row, text)}
				inputRef={fieldRef(row.id)}
				onKeyDown={(event) => {
					if (event.key === 'Escape' && picking) stopPicking()
					handleKey(event, row)
				}}
				onPaste={(event) => paste(event, row)}
				onBreak={(text, at) => {
					const typed = { ...row, text }

					const next = rows.map((each) => (each === row ? typed : each))
					edit(
						splitRow(next, typed, at, at) ?? {
							rows: next,
							caret: { id: row.id, at },
						},
					)
				}}
			/>
		)

	const picking = selecting || picked.size > 0

	// The food's picture doubles as the way to pick a line: tapped, it turns
	// into a check, and every other line shows where its check would go. From
	// then on a tap anywhere on a line picks it.
	const pickButton = (row: Row) => {
		const on = picked.has(row.id)
		const look = ingredientItemLook(row.text)

		return (
			<button
				type="button"
				aria-label={`Pick ${row.text.trim()}`}
				aria-pressed={on}
				onPointerDown={(event) => event.preventDefault()}
				onClick={() => pick(row.id)}
				className={cn(
					'group/pick absolute top-0 left-0 z-10 flex h-11 w-12 items-center justify-center',
					picking && 'h-full w-full items-start justify-start pt-2.5 pl-3',
				)}
			>
				{picking ? (
					<span
						aria-hidden
						className={cn(
							'grid size-6 place-items-center rounded-full border transition-colors',
							on
								? 'bg-kitchen-eggplant border-kitchen-eggplant text-accent-foreground'
								: 'border-foreground/40 bg-card',
						)}
					>
						{on ? <CheckIcon size={14} weight="bold" /> : null}
					</span>
				) : (
					<span
						aria-hidden
						className="group-hover/pick:ring-foreground/30 grid size-7 place-items-center rounded-full ring-2 ring-transparent transition-shadow"
					>
						{look ? <PantrySprite look={look} className="size-6" /> : null}
					</span>
				)}
			</button>
		)
	}

	const sheetRow = (row: Row, handle?: React.ReactNode) => {
		const index = rows.indexOf(row)
		const blank = isBlank(row)

		return (
			<div
				onFocus={() => setInUse(row.id)}
				onBlur={(event) => {
					const holder = event.currentTarget

					// The bar goes a moment later, so a tap below lands before the
					// rows move up.
					window.setTimeout(() => {
						if (!holder.contains(document.activeElement))
							setInUse((current) => (current === row.id ? undefined : current))
					}, 150)
				}}
			>
				<div
					data-row-id={row.id}
					onBlur={() => leave(row)}
					className={cn(
						'group/row relative flex items-stretch transition-colors',
						picked.has(row.id) && 'bg-kitchen-eggplant/10',
						flagUnnamed &&
							needsName(row) &&
							'ring-kitchen-tomato ring-2 ring-inset',
					)}
				>
					<span className={cn(handleSlotClassName, picking && 'invisible')}>
						{handle}
					</span>
					<div className="relative flex min-w-0 flex-1">
						{/* A written line shows as its card face; the field lies over it,
						    unseen, so a tap lands in the field and editing shows the
						    line as typed. */}
						{blank ? null : (
							<RowFace
								row={row}
								guess={guessFor(row)}
								className={cn(
									'group-focus-within/row:hidden',
									// The check stands where the food's picture was.
									picking && !row.heading && '*:first:invisible',
								)}
							/>
						)}
						{row.heading || blank ? null : pickButton(row)}
						<div
							className={cn(
								'relative min-w-0 flex-1',
								// Typing starts where the amount column does.
								!row.heading && '[&_textarea]:relative [&_textarea]:pl-12',
								!blank &&
									'absolute inset-0 opacity-0 group-focus-within/row:relative group-focus-within/row:inset-auto group-focus-within/row:opacity-100 [&_textarea]:h-full group-focus-within/row:[&_textarea]:h-auto',
							)}
						>
							{row.heading ? null : <AmountMark text={row.text} />}
							{field(row, index)}
						</div>
					</div>
					{/* Said in the band itself, so nothing below it moves. */}
					{flagUnnamed && needsName(row) ? (
						<span
							id={`section-name-${row.id}`}
							role="alert"
							className="mr-1 inline-flex shrink-0 items-center gap-1 self-center text-xs font-bold whitespace-nowrap"
						>
							<WarningCircleIcon
								size={14}
								weight="fill"
								aria-hidden
								className="text-kitchen-tomato"
							/>
							needs a name
						</span>
					) : null}
					{row.heading ? holding(row) : null}
					{row.heading && !row.text.trim() ? (
						<NameGuess
							title={title ?? ''}
							lines={linesUnder(row)}
							onUse={(name) => update(row.id, { text: name })}
						/>
					) : null}
					{row.heading ? (
						<SectionMenu
							name={sectionName(row)}
							first={sections[0] === row && !loose}
							last={sections.at(-1) === row}
							onStep={(by) => step(row, by)}
							onRemove={() => remove(row.id)}
						/>
					) : blank ? null : (
						<RowAction
							label={`Remove ingredient ${index + 1}`}
							onClick={() => remove(row.id)}
						>
							<X size={14} weight="bold" aria-hidden />
						</RowAction>
					)}
				</div>
				{row.heading || blank || inUse !== row.id ? null : (
					<AmountBar line={row.text} onChange={(next) => adjust(row, next)} />
				)}
			</div>
		)
	}

	const blocks = blocksOf(rows, isHeading)

	// What can be moved: every row, or the sections alone while one is carried.
	const sortable = carrying ? rows.filter(isHeading) : rows

	// The first card has no name while its lines come before any section's.
	const loose = blocks[0]?.head === undefined && blocks.length > 1

	// Its band moves too, as a stand-in until it is named.
	const sortableIds = [
		...(loose ? [looseId] : []),
		...sortable.map((row) => row.id),
	]

	// The row the gap is drawn under. Where the line came from, that is the line
	// itself, which keeps its place on the screen as it is picked up.
	const gapUnder =
		gap &&
		rows[rows.findIndex((row) => row.id === gap.id) - 1]?.id === gap.after
			? gap.id
			: gap?.after

	const gapIn = (block: Block<Row>) =>
		gap?.after === undefined
			? !block.head
			: block.head?.id === gap.after ||
				block.rows.some((row) => row.id === gap.after)

	// The rows a line can be set down among: all but itself, with their middles
	// on the screen, and how many of them its gap is under now.
	function around(id: string) {
		const others = rows.filter((row) => row.id !== id)

		return {
			others,
			at: others.findIndex((row) => row.id === gapNow.current?.after) + 1,
			// Nothing goes above the first section, where no card is.
			top: others[0]?.heading ? 1 : 0,
			middle: (index: number) => {
				const box = sheet.current
					?.querySelector(`[data-sortable-id="${others[index]?.id}"]`)
					?.getBoundingClientRect()

				return box ? box.top + box.height / 2 : undefined
			},
		}
	}

	function openGap(next: Gap | undefined) {
		gapNow.current = next
		setGap(next)
	}

	// A line in hand opens a gap where it would land, in whichever card that
	// is, and the rows around it make way.
	const placing: Placing = {
		applies: (id) => rows.some((row) => row.id === id && !row.heading),
		over: (id, middle) => {
			const now = gapNow.current

			if (!now) return
			const { others, at, top, middle: middleOf } = around(id)
			let to = at

			while (to < others.length && middle > (middleOf(to) ?? Infinity)) to++

			if (to === at)
				while (to > top && middle < (middleOf(to - 1) ?? -Infinity)) to--

			if (to === at) return
			glideNext(false, true)
			openGap({ ...now, after: others[to - 1]?.id })
		},
		drop: (id) => {
			const now = gapNow.current
			const row = rows.find((candidate) => candidate.id === id)

			if (!now || !row) return
			const after = rows.find((candidate) => candidate.id === now.after)

			// Put back where it was, nothing changed.
			if (rows[rows.indexOf(row) - 1] !== after)
				change((current) => moveAfter(current, row, after))
		},
		stop: (id, by) => {
			const { at, top, middle } = around(id)

			if (by < 0 && at <= top) return undefined
			const next = middle(by > 0 ? at : at - 1)

			return next === undefined ? undefined : next + by
		},
		says: () => {
			const after = rows.find((row) => row.id === gapNow.current?.after)

			if (!after) return `first in ${mainSection}`

			return after.heading
				? `first in ${sectionName(after)}`
				: `under ${after.text.trim()}`
		},
	}

	// Gives the first card its default name, so it can stand anywhere.
	function nameFirst(): [Row[], Row] {
		const head: Row = { id: looseId, text: mainSection, heading: true }

		setLooseId(crypto.randomUUID())

		return [[head, ...rows], head]
	}

	// While the cards are folded, each name says what it holds.
	const holding = (head: Row | undefined) => {
		const count =
			blocks
				.find((block) => block.head === head)
				?.rows.filter((line) => !isBlank(line)).length ?? 0

		return carrying ? (
			<span className="text-muted-foreground animate-in fade-in mr-2 shrink-0 self-center text-xs font-semibold whitespace-nowrap duration-200">
				{count} {count === 1 ? 'ingredient' : 'ingredients'}
			</span>
		) : null
	}

	// The sections in order, which a section's arrows step it among.
	const sections = rows.filter(isHeading)

	function step(head: Row, by: -1 | 1) {
		const next = sections[sections.indexOf(head) + by]

		if (next) {
			change((current) => moveBlock(current, isHeading, head, next))

			return
		}

		// Above the unnamed first card, which takes its default name.
		if (by === -1 && loose) {
			const [named, own] = nameFirst()
			change(() => moveBlock(named, isHeading, head, own))
		}
	}

	// The written lines of a section, to name it from.
	const linesUnder = (head: Row) =>
		(blocks.find((block) => block.head === head)?.rows ?? [])
			.map((row) => row.text.trim())
			.filter(Boolean)

	// Naming the first card, which has no name row yet, gives it one.
	function nameLoose(block: Block<Row>, text: string) {
		const head: Row = { id: looseId, text, heading: true }
		setLooseId(crypto.randomUUID())
		caret.current = { id: head.id, at: text.length }
		change((current) => {
			const first = block.rows[0]
			const at = first ? current.indexOf(first) : 0

			return [...current.slice(0, at), head, ...current.slice(at)]
		})
	}

	// The band of the card with no name, which reads as the main one, faintly,
	// until the cook names it or takes a guess.
	const looseBand = (block: Block<Row>, handle?: React.ReactNode) => {
		const written = block.rows.map((row) => row.text.trim()).filter(Boolean)

		return (
			<div
				data-row-id={handle ? looseId : undefined}
				className="flex min-w-0 flex-1 items-center"
			>
				<span className={cn(handleSlotClassName, picking && 'invisible')}>
					{handle}
				</span>
				<input
					aria-label="Section name"
					placeholder={mainSection}
					maxLength={500}
					value=""
					onChange={(event) => nameLoose(block, event.target.value)}
					className="placeholder:text-muted-foreground w-full min-w-0 flex-1 bg-transparent px-3 py-2.5 text-base font-bold outline-none"
				/>
				{written.length ? (
					<NameGuess
						title={title ?? ''}
						lines={written}
						onUse={(name) => nameLoose(block, name)}
					/>
				) : null}
				{holding(undefined)}
				{handle ? (
					<SectionMenu
						name={mainSection}
						first
						last={false}
						onStep={() => {
							const next = sections[0]

							if (!next) return
							const [named, own] = nameFirst()
							change(() => moveBlock(named, isHeading, own, next))
						}}
					/>
				) : null}
			</div>
		)
	}

	// A section is named by its heading, or by where it stands until it has one.
	const sectionName = (head: Row) =>
		head.text.trim() || `section ${rows.filter(isHeading).indexOf(head) + 1}`

	return (
		<fieldset className="flex min-w-0 flex-col gap-2">
			<legend className="sr-only">ingredients</legend>
			<ListHeader
				title="ingredients"
				fold={{
					folded,
					onFold: () => setFolded((current) => !current),
					summary: foldSummary(
						rows.filter((row) => !row.heading && row.text.trim()).length,
						'ingredient',
						'ingredients',
					),
					preview: (
						<span aria-hidden className="flex shrink-0 -space-x-1.5">
							{rows
								.flatMap((row) => {
									const look = row.heading
										? undefined
										: ingredientItemLook(row.text)

									return look ? [{ id: row.id, look }] : []
								})
								.slice(0, 4)
								.map(({ id, look }) => (
									<span
										key={id}
										className="bg-background ring-card grid size-8 place-items-center rounded-full ring-2"
									>
										<PantrySprite look={look} className="size-5" />
									</span>
								))}
						</span>
					),
				}}
			>
				{lines.length > 1 && !picking ? (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => setSelecting(true)}
					>
						select
					</Button>
				) : null}
			</ListHeader>
			{/* Folded on a phone, the list stays in the form, out of sight. */}
			<div className={cn('contents', folded && 'max-md:hidden')}>
				<RegroupOffer
					offered={!!offer}
					taken={taken?.groups}
					onTry={() => offer && apply(offer)}
					onDecline={() => setDeclined(true)}
					onUndo={undo}
				/>
				{picking ? (
					<PickBar
						count={picked.size}
						sections={[
							...(loose ? [undefined] : []),
							...sections.filter((head) => head.text.trim()),
						].map((head) => ({
							key: head?.id ?? looseId,
							label: head?.text.trim() ?? mainSection,
							onSelect: () => movePickedTo(head),
						}))}
						onMakeSection={makeSection}
						onRemove={removePicked}
						onClear={stopPicking}
					/>
				) : null}
				{rows.map((row) => (
					<Fragment key={row.id}>
						<input type="hidden" name="ingredient" value={lineOf(row)} />
						<input
							type="hidden"
							name="ingredient-category"
							value={row.heading ? '' : (row.category ?? '')}
						/>
					</Fragment>
				))}
				<SortableList
					items={sortableIds}
					describe={describe}
					onPickUp={(id) => {
						if (id === looseId && loose) {
							// Picked up, the first card takes its default name.
							glideNext(false, true)
							hold(id)
							beforeNaming.current = { rows, id: looseId }
							const [named] = nameFirst()
							change(() => named)
							setCarrying(id)

							return
						}

						if (placing.applies(id)) {
							// Whatever was being written lets go, or its bar would hold
							// the rows apart.
							if (document.activeElement instanceof HTMLTextAreaElement)
								document.activeElement.blur()
							openGap({
								id,
								after: rows[rows.findIndex((row) => row.id === id) - 1]?.id,
								height:
									sheet.current
										?.querySelector(`[data-sortable-id="${id}"]`)
										?.getBoundingClientRect().height ?? 44,
							})

							return
						}

						glideNext(false, true)
						hold(id)
						setCarrying(id)
					}}
					onPutDown={() => {
						glideNext(false, true)
						openGap(undefined)

						const unmoved = beforeNaming.current
						beforeNaming.current = undefined

						if (unmoved) {
							setLooseId(unmoved.id)
							change(() => unmoved.rows)
						}

						if (carrying) hold(carrying)
						setCarrying(undefined)
					}}
					placing={placing}
					// Only sections come here: lines are placed.
					onMove={(from, to) => {
						beforeNaming.current = undefined
						let list = rows
						let target = rows.find((row) => row.id === sortableIds[to])
						const moving = rows.find((row) => row.id === sortableIds[from])

						if (!moving?.heading) return

						// Onto the first card's band: it goes above, which names the card.
						if (!target && sortableIds[to] === looseId)
							[list, target] = nameFirst()

						if (!target) return
						const next = list
						const onto = target

						// A section's name carries its whole card, to wherever the card
						// it is dropped in stands.
						change(() => moveBlockTo(next, isHeading, moving, onto))
					}}
					overlay={(id) => {
						const row = rows.find((candidate) => candidate.id === id)

						// A section carries its lines, so it says how many.
						const under = row?.heading
							? (blocks
									.find((block) => block.head === row)
									?.rows.filter((line) => !isBlank(line)).length ?? 0)
							: 0

						return row ? (
							<div className="flex pl-7 pointer-coarse:pl-0">
								<RowFace row={row}>
									{row.heading ? (
										<span className="text-muted-foreground text-sm font-semibold">
											{under} {under === 1 ? 'ingredient' : 'ingredients'}
										</span>
									) : null}
								</RowFace>
							</div>
						) : null
					}}
				>
					{/* Each section is a card of its own, ending in a row that adds
					    to it; a section not yet named or filled waits dashed. */}
					{/* While a section is carried, the cards close up into one list of
					    names that touch, which is what the drag sorts by. */}
					<div
						ref={sheet}
						className={cn(
							'flex flex-col',
							carrying
								? 'divide-border border-input bg-card divide-y overflow-hidden rounded-xl border'
								: 'gap-3',
						)}
					>
						{blocks.map((block) => {
							const head = block.head
							const empty = !block.rows.some((row) => !isBlank(row))

							return (
								<div key={head?.id ?? looseId} className="relative">
									<ul
										aria-label={head ? sectionName(head) : 'ingredient lines'}
										className={cn(
											'divide-border flex flex-col divide-y',
											carrying
												? ''
												: head && empty && !head.text.trim()
													? 'border-foreground/30 rounded-xl border border-dashed'
													: 'bg-card border-input rounded-xl border',
											// The card the line in hand would land in.
											gap &&
												gapIn(block) &&
												'border-kitchen-eggplant border-solid',
										)}
									>
										{/* A card with no name is the main one: its band reads so,
										    faintly, until the cook names it or takes a guess. */}
										{head ? null : loose ? (
											// With other sections, the main card moves like them;
											// moving it gives it its default name.
											<SortableRow
												key={looseId}
												id={looseId}
												label={`Move ${mainSection}`}
												className={cn(
													listRowClassName,
													'group/row bg-secondary flex items-center',
												)}
												handleClassName={handleClassName}
											>
												{(handle) => looseBand(block, handle)}
											</SortableRow>
										) : (
											<li
												className={cn(
													listRowClassName,
													'bg-secondary flex items-center',
												)}
											>
												{looseBand(block)}
											</li>
										)}
										{gap && !head && gapUnder === undefined ? (
											<GapRow height={gap.height} />
										) : null}
										{[
											...(head ? [head] : []),
											...(carrying ? [] : block.rows),
										].map((row) => (
											<Fragment key={row.id}>
												<SortableRow
													lifted={gap?.id === row.id ? gap.height : undefined}
													id={row.id}
													label={`Move ${describe(row.id)}`}
													className={cn(
														listRowClassName,
														'block',
														// A section's name is its card's title: a tinted band
														// across the top, not another line.
														row.heading && 'bg-secondary',
													)}
													handleClassName={cn(
														handleClassName,
														// A blank line has nothing to carry.
														isBlank(row) && 'hidden',
													)}
												>
													{(handle) => sheetRow(row, handle)}
												</SortableRow>
												{/* A gap is new wherever it opens, so no row is taken
											    out of the page to make room for it. */}
												{gap && gapUnder === row.id ? (
													<GapRow height={gap.height} />
												) : null}
											</Fragment>
										))}
										{head && !carrying ? (
											<SectionLines
												title={title ?? ''}
												section={head.text}
												asked={named.has(head.id)}
												lines={lines}
												onAdd={(added) =>
													change((current) => {
														const end = block.rows.at(-1) ?? head
														const at = current.indexOf(end) + 1

														return [
															...current.slice(0, at),
															...toRows(added),
															...current.slice(at),
														]
													})
												}
											/>
										) : null}
										{carrying ? null : (
											<ListAddRow
												what="ingredient"
												label={
													head
														? `add ingredient to ${sectionName(head)}`
														: undefined
												}
												onAdd={() => addTo(block)}
											/>
										)}
									</ul>
								</div>
							)
						})}
						{/* A new section is a new card, so the way to one is shaped
						    like the card it makes, below the rest. */}
						{carrying ? null : (
							<button
								type="button"
								onClick={addSection}
								// One empty card at a time: it fills, or goes, before another.
								disabled={blocks.some(
									(block) => !block.rows.some((row) => !isBlank(row)),
								)}
								className="border-foreground/30 text-muted-foreground enabled:hover:text-foreground enabled:hover:border-foreground/50 flex min-h-12 items-center gap-3 rounded-xl border border-dashed px-3 text-left text-sm font-semibold transition-colors disabled:opacity-50"
							>
								<span aria-hidden className="grid size-6 place-items-center">
									<Plus size={14} weight="bold" />
								</span>
								add section
							</button>
						)}
					</div>
				</SortableList>
				{title === undefined || carrying ? null : (
					<IngredientSuggestions
						title={title}
						lines={lines}
						onAdd={(added, heading) =>
							change((current) => addLines(current, added, heading))
						}
					/>
				)}
			</div>
		</fieldset>
	)
}

type Gap = { id: string; after: string | undefined; height: number }

// The room made for a line in hand, as tall as the line.
function GapRow({ height }: { height: number }) {
	return (
		<li
			aria-hidden
			className="bg-kitchen-eggplant/10"
			// oxlint-disable-next-line shadcn/no-inline-styles
			style={{ height }}
		/>
	)
}

// What can be done to a whole section, behind one mark, so its name keeps the
// room.
function SectionMenu({
	name,
	first,
	last,
	onStep,
	onRemove,
}: {
	name: string
	first: boolean
	last: boolean
	onStep: (by: -1 | 1) => void
	onRemove?: () => void
}) {
	return (
		<RecipeMenu
			label={`options for section ${name}`}
			items={[
				...(first
					? []
					: [
							{
								key: 'up',
								label: 'move up',
								icon: ArrowUpIcon,
								onSelect: () => onStep(-1),
							},
						]),
				...(last
					? []
					: [
							{
								key: 'down',
								label: 'move down',
								icon: ArrowDownIcon,
								onSelect: () => onStep(1),
							},
						]),
				...(onRemove
					? [
							{
								key: 'remove',
								label: 'ungroup, keep lines',
								icon: X,
								onSelect: onRemove,
							},
						]
					: []),
			]}
		/>
	)
}

// What to do with the lines picked: move them to a section together, or remove
// them.
function PickBar({
	count,
	sections,
	onMakeSection,
	onRemove,
	onClear,
}: {
	count: number
	sections: { key: string; label: string; onSelect: () => void }[]
	onMakeSection: () => void
	onRemove: () => void
	onClear: () => void
}) {
	return (
		<output className="floating bg-card animate-in fade-in slide-in-from-top-1 sticky top-2 z-20 flex min-h-12 items-center gap-1 px-1 py-1 duration-200">
			<Button
				type="button"
				variant="ghost"
				size="icon"
				aria-label="stop picking"
				onClick={onClear}
			>
				<X weight="bold" aria-hidden />
			</Button>
			<span className="min-w-0 flex-1 text-sm font-bold">
				{count ? `${count} picked` : 'tap lines to pick them'}
			</span>
			{count ? (
				<>
					<Button
						type="button"
						variant="ghost"
						size="icon"
						aria-label="remove picked"
						onClick={onRemove}
					>
						<TrashIcon aria-hidden />
					</Button>
					{sections.length ? (
						<RecipeMenu
							trigger="move to"
							label="move to"
							items={[
								...sections.map((section) => ({
									...section,
									icon: FolderSimpleIcon,
								})),
								{
									key: 'new',
									label: 'new section',
									icon: Plus,
									onSelect: onMakeSection,
								},
							]}
						/>
					) : (
						<Button type="button" size="sm" onClick={onMakeSection}>
							make section
						</Button>
					)}
				</>
			) : null}
		</output>
	)
}

// Lines a section just named here could hold, drawn faintly inside it until
// the cook adds them all or waves them off. Nothing shows for a name the
// assistant knows nothing about.
function SectionLines({
	onAdd,
	...asking
}: Parameters<typeof useSectionLines>[0] & {
	onAdd: (lines: string[]) => void
}) {
	const { section, found, finish } = useSectionLines(asking)

	if (!found.length) return null

	// The foods alone, a few of them, so the offer stays one line.
	const foods = found.map((line) => splitIngredientAmount(line).name)
	const more = foods.length - 3

	return (
		<li className="border-kitchen-eggplant/30 bg-kitchen-eggplant/5 flex min-h-11 items-center gap-2 border-t border-dashed py-1 pr-1 pl-3">
			<SparkleIcon
				size={14}
				weight="fill"
				aria-hidden
				className="text-kitchen-eggplant shrink-0"
			/>
			<span
				aria-label={`suggested for ${section}: ${found.join(', ')}`}
				className="text-foreground/70 min-w-0 flex-1 truncate text-sm"
			>
				{foods.slice(0, 3).join(', ')}
				{more > 0 ? ` +${more}` : ''}
			</span>
			<button
				type="button"
				onClick={() => {
					onAdd(found)
					finish()
				}}
				className="text-kitchen-eggplant hover:bg-kitchen-eggplant/10 min-h-10 shrink-0 rounded-md px-3 text-sm font-bold transition-colors"
			>
				add {found.length === 1 ? 'it' : found.length}
			</button>
			<button
				type="button"
				aria-label={`No thanks to suggestions for ${section}`}
				onClick={() => finish()}
				className="text-muted-foreground hover:text-foreground grid size-10 shrink-0 place-items-center rounded-md"
			>
				<X size={14} weight="bold" aria-hidden />
			</button>
		</li>
	)
}

// The amount a line is typed with, marked under the text once it is finished,
// so the cook sees it has been read as the amount. The text over it is the
// field's own; this only paints the mark behind it, letter for letter.
function AmountMark({ text }: { text: string }) {
	const amount = settledAmount(text)

	if (!amount) return null

	return (
		<span
			aria-hidden
			className="pointer-events-none absolute inset-0 hidden px-3 py-2.5 pl-12 text-base font-normal wrap-break-word whitespace-pre-wrap text-transparent group-focus-within/row:block"
		>
			{/* The mark reaches up, down and left, never right, so the space
			    before the food stays clear. */}
			<span className="bg-kitchen-yolk/45 -ml-0.75 rounded-md py-0.75 pl-0.75">
				{amount}
			</span>
			{text.slice(amount.length)}
		</span>
	)
}

// A name a section with none could take, from what is in it: a faint chip
// beside the blank name, taken with a tap. Nothing shows without a good guess.
function NameGuess({
	title,
	lines,
	onUse,
}: {
	title: string
	lines: string[]
	onUse: (name: string) => void
}) {
	const name = useSectionName(title, lines)

	if (!name) return null

	return (
		<button
			type="button"
			aria-label={`Name it ${name}`}
			onPointerDown={(event) => event.preventDefault()}
			onClick={() => onUse(name)}
			className="border-kitchen-eggplant/40 text-kitchen-eggplant bg-background hover:bg-kitchen-eggplant/10 mr-2 inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border border-dashed px-2.5 text-xs font-semibold whitespace-nowrap transition-colors"
		>
			<SparkleIcon size={12} weight="fill" aria-hidden />
			{name}
		</button>
	)
}

// A row as it reads on the recipe: a line set out like a printed card, or a
// group's name in bold. `children` follow the name.
function RowFace({
	row,
	className,
	guess,
	children,
}: {
	row: Row
	className?: string
	guess?: React.ReactNode
	children?: React.ReactNode
}) {
	return row.heading ? (
		<span
			className={cn(
				'flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-base font-bold',
				className,
			)}
		>
			<span className="min-w-0 wrap-break-word">{row.text}</span>
			{children}
		</span>
	) : (
		<IngredientLineView line={row.text} className={className} guess={guess} />
	)
}

// The one offer of a better grouping, and the bar it turns into while the
// grouping is rows in the list.
function RegroupOffer({
	offered,
	taken,
	onTry,
	onDecline,
	onUndo,
}: {
	offered: boolean
	// How many sections the grouping just taken made.
	taken: number | undefined
	onTry: () => void
	onDecline: () => void
	onUndo: () => void
}) {
	const sparkle = <SparkleIcon size={16} weight="fill" aria-hidden />

	// Taken, the pill says what changed, with the way to put it back.
	if (taken !== undefined)
		return (
			<div className="animate-in fade-in flex items-center gap-2 duration-300">
				<output className="bg-kitchen-eggplant/10 text-kitchen-eggplant inline-flex min-h-10 items-center rounded-full">
					<span className="inline-flex items-center gap-2 pr-2 pl-3 text-sm font-bold">
						{sparkle}
						organized into {taken} {taken === 1 ? 'section' : 'sections'}
					</span>
					<button
						type="button"
						aria-label="undo"
						onClick={onUndo}
						className="hover:bg-kitchen-eggplant/10 grid min-h-10 w-9 place-items-center rounded-r-full transition-colors"
					>
						<ArrowUUpLeftIcon size={14} weight="bold" aria-hidden />
					</button>
				</output>
			</div>
		)

	if (!offered) return null

	// One pill: the offer, and beside it inside the pill, the way to wave it off.
	return (
		<div className="animate-in fade-in slide-in-from-top-1 flex items-center gap-2 duration-300">
			<span className="bg-kitchen-eggplant/10 text-kitchen-eggplant inline-flex min-h-10 items-center rounded-full">
				<button
					type="button"
					onClick={onTry}
					className="hover:bg-kitchen-eggplant/10 inline-flex min-h-10 items-center gap-2 rounded-l-full pr-2 pl-3 text-sm font-bold transition-colors"
				>
					{sparkle}
					organize
					<span className="text-kitchen-eggplant/70 font-semibold max-sm:hidden">
						by when things go in
					</span>
				</button>
				<button
					type="button"
					aria-label="not now"
					onClick={onDecline}
					className="hover:bg-kitchen-eggplant/10 grid min-h-10 w-9 place-items-center rounded-r-full transition-colors"
				>
					<X size={14} weight="bold" aria-hidden />
				</button>
			</span>
		</div>
	)
}
