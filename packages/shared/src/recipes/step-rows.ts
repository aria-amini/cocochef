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
