import { describe, expect, test } from 'vite-plus/test'

import { dropStep, type StepRow } from './step-rows'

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
