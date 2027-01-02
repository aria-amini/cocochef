import { describe, expect, test } from 'vite-plus/test'

import { stepRows } from './step-groups'
import {
	addStepSection,
	dropStep,
	type StepRow,
	joinStep,
	leaveStep,
	rowsFromSteps,
	splitStep,
	storedSteps,
} from './step-rows'

const row = (id: string): StepRow => ({
	id,
	text: id,
	nested: id.includes('.'),
})

const rows = ['1', '1.1', '1.2', '2', '3', '3.1'].map(row)

const drop = (id: string, order: string[]) =>
	dropStep(
		rows,
		order.map((each) => rows.find((candidate) => candidate.id === each)!),
		id,
	).map((each) => each.id)

describe('dropping a step', () => {
	test('brings its sub-steps along', () => {
		expect(drop('1', ['1.1', '1.2', '2', '1', '3', '3.1'])).toEqual([
			'2',
			'1',
			'1.1',
			'1.2',
			'3',
			'3.1',
		])
	})

	test('lands past the sub-steps of the step it is dropped among', () => {
		expect(drop('2', ['1', '1.1', '2', '1.2', '3', '3.1'])).toEqual([
			'1',
			'1.1',
			'1.2',
			'2',
			'3',
			'3.1',
		])
	})

	test('leaves a list it did not move in as it was', () => {
		expect(
			drop(
				'1',
				rows.map(({ id }) => id),
			),
		).toEqual(rows.map(({ id }) => id))
	})

	test('moves a sub-step on its own', () => {
		expect(drop('1.1', ['1', '1.2', '2', '1.1', '3', '3.1'])).toEqual([
			'1',
			'1.2',
			'2',
			'1.1',
			'3',
			'3.1',
		])
	})
})

describe('writing steps', () => {
	const step = (id: string, text: string, nested = false) => ({
		id,
		text,
		nested,
	})

	const rows = [
		step('a', 'boil the pasta'),
		step('b', 'salt it', true),
		step('c', 'drain'),
	]

	const texts = (edited: { rows: { text: string }[] } | undefined) =>
		edited?.rows.map((row) => row.text)

	test('breaks a line, then splits the step there, past its sub-steps', () => {
		const broken = splitStep(rows, rows[0]!, 4, 4)

		expect(texts(broken)).toEqual(['boil\n the pasta', 'salt it', 'drain'])
		expect(broken?.caret).toEqual({ id: 'a', at: 5 })

		const split = splitStep(broken!.rows, broken!.rows[0]!, 5, 5)

		expect(texts(split)).toEqual(['boil', 'salt it', 'the pasta', 'drain'])
	})

	test('keeps the line breaks of a sub-step when it is read back', () => {
		const stored = storedSteps([rows[0]!, step('b', 'salt it\nwell', true)])

		expect(rowsFromSteps(stored)[1]).toMatchObject({
			text: 'salt it\nwell',
			nested: true,
		})
		expect(stepRows(stored)).toMatchObject([
			{ kind: 'group', children: [{ text: 'salt it\nwell' }] },
		])
	})

	test('makes room above from the start of a step', () => {
		expect(texts(splitStep(rows, rows[2]!, 0, 0))).toEqual([
			'boil the pasta',
			'salt it',
			'',
			'drain',
		])
		expect(texts(splitStep(rows, rows[0]!, 0, 5))).toEqual([
			'',
			'the pasta',
			'salt it',
			'drain',
		])
	})

	test('steps out of an empty sub-step', () => {
		const empty = [rows[0]!, step('d', '', true)]

		expect(splitStep(empty, empty[1]!, 0, 0)?.rows[1]?.nested).toBe(false)
	})

	test('starts a section from a line ending in a colon, between steps', () => {
		const named = [rows[0]!, step('d', 'For the sauce:'), rows[2]!]
		const edited = splitStep(named, named[1]!, 14, 14)

		expect(texts(edited)).toEqual([
			'boil the pasta',
			'For the sauce',
			'',
			'drain',
		])
		expect(edited?.rows[2]?.nested).toBe(true)
		expect(edited?.caret.id).toBe(edited?.rows[2]?.id)
	})

	test('goes to the step waiting in a section just added', () => {
		const { rows: added } = addStepSection(rows)

		const written = added.map((row, index) =>
			index === 3 ? { ...row, text: 'sauce' } : row,
		)

		const edited = splitStep(written, written[3]!, 5, 5)

		expect(edited?.rows).toHaveLength(5)
		expect(edited?.caret.id).toBe(added[4]?.id)
	})

	test('joins a step to the one above, the caret where they meet', () => {
		const joined = joinStep(rows, rows[2]!)

		expect(texts(joined)).toEqual(['boil the pasta', 'salt it drain'])
		expect(joined?.caret).toEqual({ id: 'b', at: 8 })
	})

	test('drops a section left without a name, and not while it is written', () => {
		const { rows: added } = addStepSection(rows)
		const [name, first] = added.slice(-2)

		expect(leaveStep(added, name!.id, () => false)).toEqual(rows)
		expect(leaveStep(added, name!.id, (id) => id === first!.id)).toBe(added)
		expect(leaveStep(rows, rows[0]!.id, () => false)).toBe(rows)
	})
})
