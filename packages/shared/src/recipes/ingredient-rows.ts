import type { RegroupGroup } from '../assistant/regroup'
import type { PantryCategory } from '../pantry/model'
import {
	formatIngredientHeading,
	ingredientHeading,
	settleAmount,
	settledAmount,
} from './ingredient-line'
import type { IngredientCategories } from './model'

// An ingredient is the line as the cook wrote it ("a knob of butter"); a
// heading row names the group under it ("for the sauce").
export type IngredientRow = {
	id: string
	text: string
	heading?: true | undefined
	// Picked by the cook; without one the group is guessed from the food.
	category?: PantryCategory | undefined
}

// Where the caret goes once the rows have changed.
export type Caret = { id: string; at: number }

// The rows after an edit, and where the caret goes.
export type Edited = { rows: IngredientRow[]; caret: Caret }

// What the card with no name is called until it is named.
export const mainSection = 'main ingredients'

export const newRow = (text = ''): IngredientRow => ({
	id: crypto.randomUUID(),
	text,
})

export const newHeading = (text = ''): IngredientRow => ({
	id: crypto.randomUUID(),
	text,
	heading: true,
})

export function toRows(
	lines: string[],
	categories: IngredientCategories = {},
): IngredientRow[] {
	return lines.map((line): IngredientRow => {
		const heading = ingredientHeading(line)

		return heading === undefined
			? { ...newRow(line), category: categories[line] }
			: newHeading(heading)
	})
}

// A row as it is saved.
export function lineOf(row: IngredientRow) {
	return row.heading ? formatIngredientHeading(row.text) : row.text.trim()
}

export const isBlank = (row: IngredientRow) => !row.heading && !row.text.trim()

export const isHeading = (row: IngredientRow) => Boolean(row.heading)

// A list is never empty: a lone blank line waits to be written in.
export const orBlank = (rows: IngredientRow[]) =>
	rows.length ? rows : [newRow()]

// A line that ends in a colon names a group: "for the sauce:".
const namesGroup = (text: string) => /\S:\s*$/.test(text)

// Return in the middle of a line splits it there, and a line ending in a
// colon becomes the name of a group. Nothing on an empty line, which has
// nothing to split off.
export function splitRow(
	rows: IngredientRow[],
	row: IngredientRow,
	start: number,
	end: number,
): Edited | undefined {
	if (isBlank(row)) return undefined

	// At a line's start, a new line is made above it, ready to write in.
	if (!row.heading && start === 0 && end === 0) {
		const above = newRow()

		return {
			rows: rows.flatMap((each) =>
				each.id === row.id ? [above, each] : [each],
			),
			caret: { id: above.id, at: 0 },
		}
	}

	const before = row.text.slice(0, start)
	const after = row.text.slice(end)
	const group = !row.heading && namesGroup(before) && !after.trim()
	const next = newRow(after.trimStart())

	return {
		rows: rows.flatMap((candidate) =>
			candidate.id === row.id
				? [
						group
							? {
									id: row.id,
									text: before.replace(/:\s*$/, '').trim(),
									heading: true as const,
								}
							: { ...row, text: before.trimEnd() },
						next,
					]
				: [candidate],
		),
		caret: { id: next.id, at: 0 },
	}
}

// Backspace at a line's start joins it to the line above, or turns a group's
// name back into a line.
export function joinRow(
	rows: IngredientRow[],
	row: IngredientRow,
): Edited | undefined {
	if (row.heading)
		return {
			rows: rows.map((candidate) =>
				candidate.id === row.id ? { ...row, heading: undefined } : candidate,
			),
			caret: { id: row.id, at: 0 },
		}

	const previous = rows[rows.indexOf(row) - 1]

	if (!previous) return undefined

	// Two written halves meet at a space, as the words they were.
	const gap =
		previous.text.trim() && row.text.trim() && !/\s$/.test(previous.text)
			? ' '
			: ''

	return {
		rows: rows.flatMap((candidate) =>
			candidate.id === previous.id
				? [{ ...candidate, text: candidate.text + gap + row.text }]
				: candidate.id === row.id
					? []
					: [candidate],
		),
		caret: { id: previous.id, at: previous.text.length + gap.length },
	}
}

// Several lines pasted into one: the first takes its place, the rest follow.
export function pasteRows(
	rows: IngredientRow[],
	row: IngredientRow,
	lines: string[],
): Edited | undefined {
	const [first, ...added] = toRows(lines)

	if (!first || !added.length) return undefined

	const last = added.at(-1) ?? first

	return {
		rows: rows.flatMap((candidate) =>
			candidate.id === row.id
				? [{ ...first, id: row.id }, ...added]
				: [candidate],
		),
		caret: { id: last.id, at: last.text.length },
	}
}

// A line as typed, its amount shortened once it is finished ("1 tablespoon "
// becomes "1 tbsp "), with the caret kept where the cook was typing. No caret
// means the text is as they typed it.
export function settleTyped(text: string, at: number) {
	const settled = settleAmount(text)

	if (settled === text) return { text }

	const typed = settledAmount(text)?.length ?? 0
	const shift = text.length - settled.length

	return {
		text: settled,
		// After the amount, the caret moves back as it shortens; inside it, the
		// caret stays put, within the shorter amount.
		at: at >= typed ? at - shift : Math.min(at, typed - shift),
	}
}

// Suggested lines go after the last written row, past any blank ones.
export function addLines(
	rows: IngredientRow[],
	lines: string[],
	heading?: string,
) {
	const end = rows.map((row) => Boolean(lineOf(row))).lastIndexOf(true)

	return [
		...rows.slice(0, end + 1),
		...toRows(heading ? [formatIngredientHeading(heading), ...lines] : lines),
	]
}

// The categories the cook picked, by the line they were picked for.
export const pickedCategories = (
	rows: { text: string; category?: string | undefined }[],
) =>
	Object.fromEntries(
		rows.flatMap(({ text, category }) => {
			const line = text.trim()

			return line && category ? [[line, category] as const] : []
		}),
	)

const sameName = (a: string, b: string) =>
	a.trim().toLowerCase() === b.trim().toLowerCase()

// The written rows regrouped: each group's lines under its name, a name the
// list already has kept as it is. Nothing when the groups miss a line, or would
// leave the list as it was.
export function regrouped(rows: IngredientRow[], groups: RegroupGroup[]) {
	const written = rows.filter((row) => lineOf(row))
	const lines = written.filter((row) => !row.heading)
	const next: IngredientRow[] = []

	for (const group of groups) {
		if (group.heading) {
			const name = group.heading

			next.push(
				written.find(
					(row) =>
						row.heading && sameName(row.text, name) && !next.includes(row),
				) ?? newHeading(name),
			)
		}

		for (const index of group.lines) {
			const row = written[index]

			if (!row || row.heading || next.includes(row)) return undefined
			next.push(row)
		}
	}

	if (next.filter((row) => !row.heading).length !== lines.length)
		return undefined

	const same =
		next.length === written.length &&
		next.every((row, index) => row === written[index])

	return same ? undefined : next
}
