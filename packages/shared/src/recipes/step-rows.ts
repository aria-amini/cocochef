import { formatSubStep, isSubStep } from './step-groups'

// A sub-step is stored as "- text" under its step; in the editor it is a row
// with `nested` set, and the marker is written back by `storedSteps`.
export type StepRow = { id: string; text: string; nested: boolean }

export type NewStepRow = Omit<StepRow, 'id'>

// The first row has nothing above it to nest under.
export const isSub = (row: { nested: boolean }, index: number) =>
	row.nested && index > 0

export const isStep = (row: { nested: boolean }, index: number) =>
	!isSub(row, index)

export const toStepRows = (lines: NewStepRow[]): StepRow[] =>
	(lines.length ? lines : [{ text: '', nested: false }]).map((line) => ({
		id: crypto.randomUUID(),
		...line,
	}))

export const rowsFromSteps = (steps: string[]) =>
	toStepRows(
		steps.map((step, index) => ({
			text: isSubStep(step) ? step.trim().replace(/^-\s+/, '') : step,
			nested: index > 0 && isSubStep(step),
		})),
	)

// "3" for a step and "3.2" for the second sub-step of step 3, as on the page.
export function stepLabels(rows: NewStepRow[]) {
	let number = 0
	let sub = 0

	return rows.map((row, index) => {
		if (isSub(row, index)) {
			sub += 1

			return `${number}.${sub}`
		}

		number += 1
		sub = 0

		return String(number)
	})
}

// The rows after an edit, and where the caret goes.
export type EditedSteps = {
	rows: StepRow[]
	caret: { id: string; at: number }
}

// Return breaks a line inside a step, and a second Return, on the empty line
// that left, splits the step there: at its end, that starts the next one, past
// any sub-steps, which stay with the step they are under. At a step's start it
// makes room above. On an empty sub-step it steps back out; on an empty step
// there is nothing to split.
export function splitStep(
	rows: StepRow[],
	row: StepRow,
	start: number,
	end: number,
): EditedSteps | undefined {
	const index = rows.indexOf(row)

	if (!row.text.trim())
		return isSub(row, index)
			? {
					rows: rows.map((each) =>
						each === row ? { ...row, nested: false } : each,
					),
					caret: { id: row.id, at: 0 },
				}
			: undefined

	const before = row.text.slice(0, start).trimEnd()
	const after = row.text.slice(end).trimStart()
	const below = rows[index + 1]

	// A line ending in a colon names a section, as in the ingredients, and what
	// is written next goes in it.
	if (!isSub(row, index) && !after && /\S:$/.test(before)) {
		const name = { ...row, text: before.slice(0, -1).trimEnd() }

		const first =
			below?.nested && !below.text.trim()
				? below
				: { id: crypto.randomUUID(), text: '', nested: true }

		return {
			rows: [
				...rows.slice(0, index),
				name,
				first,
				...rows.slice(index + (first === below ? 2 : 1)),
			],
			caret: { id: first.id, at: 0 },
		}
	}

	// A section's name is one line, with its first step waiting under it.
	const named = !isSub(row, index) && below?.nested && !below.text.trim()

	if (before && !named && !/\n[^\S\n]*$/.test(row.text.slice(0, start)))
		return {
			rows: rows.map((each) =>
				each === row
					? {
							...row,
							text: `${row.text.slice(0, start)}\n${row.text.slice(end)}`,
						}
					: each,
			),
			caret: { id: row.id, at: start + 1 },
		}

	// A blank row already waiting below is the next one.
	if (!after && below && !below.text.trim())
		return {
			rows: rows.map((each) =>
				each === row ? { ...row, text: before } : each,
			),
			caret: { id: below.id, at: 0 },
		}

	const next: StepRow = {
		id: crypto.randomUUID(),
		text: before ? after : '',
		nested: isSub(row, index),
	}

	const caret = { id: next.id, at: 0 }

	if (!before)
		return {
			rows: [
				...rows.slice(0, index),
				next,
				{ ...row, text: row.text.slice(end) },
				...rows.slice(index + 1),
			],
			caret,
		}

	let at = index + 1

	if (!next.nested) while (rows[at]?.nested) at++

	return {
		rows: [
			...rows.slice(0, index),
			{ ...row, text: before },
			...rows.slice(index + 1, at),
			next,
			...rows.slice(at),
		],
		caret,
	}
}

// Backspace at a step's start joins it to the row above.
export function joinStep(
	rows: StepRow[],
	row: StepRow,
): EditedSteps | undefined {
	const index = rows.indexOf(row)
	const above = rows[index - 1]

	if (!above) return undefined

	const kept = above.text.trimEnd()
	const gap = kept && row.text.trim() ? ' ' : ''

	return {
		rows: [
			...rows.slice(0, index - 1),
			{ ...above, text: kept + gap + row.text.trimStart() },
			...rows.slice(index + 1),
		],
		caret: { id: above.id, at: kept.length + gap.length },
	}
}

// A section at the end: its name to write, and a first step waiting in it.
export function addStepSection(rows: StepRow[]): EditedSteps {
	const [name, first] = toStepRows([
		{ text: '', nested: false },
		{ text: '', nested: true },
	])

	if (!name || !first) throw new Error('a section has a name and a step')

	return {
		rows: [...rows.filter((row) => row.text.trim()), name, first],
		caret: { id: name.id, at: 0 },
	}
}

// A step left blank goes when the cook moves on, unless it is all there is. A
// section still waiting for its name goes with the blank step in it, but not
// while either is being written.
export function leaveStep(
	rows: StepRow[],
	id: string,
	writing: (id: string) => boolean,
): StepRow[] {
	const index = rows.findIndex((row) => row.id === id)
	const left = rows[index]

	if (!left || left.text.trim() || rows.length === 1) return rows

	const below = rows[index + 1]
	const waiting = below?.nested && !below.text.trim() ? below : undefined

	if (writing(left.id) || (waiting && writing(waiting.id))) return rows

	const kept = rows.filter((row) => row !== left && row !== waiting)

	return kept.length ? kept : toStepRows([])
}

// The rows as they are saved: blank ones dropped, sub-steps marked.
export const storedSteps = (rows: NewStepRow[]) =>
	rows.flatMap((row, index) => {
		const text = row.text.trim()

		if (!text) return []

		return isSub(row, index) ? [formatSubStep(text)] : [text]
	})

// The rows after one was dropped somewhere new, as a list that only knows
// rows would leave them. A step brings its sub-steps along, and lands past
// another step's rather than among them.
export function dropStep(
	before: StepRow[],
	after: StepRow[],
	id: string,
): StepRow[] {
	const from = before.findIndex((row) => row.id === id)
	const moved = before[from]

	if (!moved || isSub(moved, from)) return after

	const next = before.findIndex((row, index) => index > from && !row.nested)
	const under = before.slice(from + 1, next < 0 ? undefined : next)
	const rest = after.filter((row) => row !== moved && !under.includes(row))

	let at = after
		.slice(0, after.indexOf(moved))
		.filter((row) => !under.includes(row)).length

	while (at > 0 && rest[at]?.nested) at++

	return [...rest.slice(0, at), moved, ...under, ...rest.slice(at)]
}
