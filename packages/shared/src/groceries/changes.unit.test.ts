import { describe, expect, test, vi } from 'vite-plus/test'

import type { Sent } from './change-queue'
import {
	type Change,
	type GroceryItem,
	markRead,
	parseChange,
	sendChange,
	shownList,
} from './changes'

type Sending = { fetch: typeof fetch; headers?: Record<string, string> }

vi.mock('@/lib/groceries/server', () => ({
	deleteGrocery: ({ fetch, headers = {} }: Sending) =>
		fetch('/remove', { headers }),
}))

const line = (id: string, ticked = false): GroceryItem => ({
	id,
	userId: 'cook',
	text: id,
	category: 'other',
	brand: null,
	recipes: [],
	checkedAt: ticked ? new Date(1) : null,
	stockedId: null,
	stockedWas: null,
	createdAt: new Date(0),
})

describe('grocery changes', () => {
	test('say who made them, and tell a sign-in from a no', async () => {
		const signal = new AbortController().signal
		const answer = vi.fn<typeof fetch>()

		vi.stubGlobal('fetch', answer)
		answer.mockResolvedValueOnce(new Response(null, { status: 200 }))
		await sendChange({ kind: 'remove', id: 'milk' }, signal, 'cook')
		expect(answer).toHaveBeenCalledWith('/remove', {
			headers: { 'x-cocochef-cook': 'cook' },
		})

		answer.mockResolvedValueOnce(new Response(null, { status: 401 }))
		await expect(
			sendChange({ kind: 'remove', id: 'milk' }, signal, 'cook'),
		).rejects.toMatchObject({ status: 401 })
		vi.unstubAllGlobals()
	})

	test('come back from the device as they were', () => {
		const change: Change = { kind: 'clear', items: [line('milk', true)] }

		expect(parseChange(JSON.stringify(change))).toEqual(change)
		expect(parseChange('{')).toBeUndefined()
	})

	test('show over a list read before they landed, and not over a later one', () => {
		const changes = [
			{
				change: { kind: 'check', id: 'milk', checkedAt: '2027-01-01' } as const,
				landed: 1,
			},
		]

		const before = [line('milk')]
		// Unticked since, on another device.
		const after = [line('milk')]

		markRead(before, 0)
		markRead(after, 1)
		expect(shownList(before, changes).items[0]?.checkedAt).toBeTruthy()
		expect(shownList(after, changes).items[0]?.checkedAt).toBeNull()
	})

	test('a clear says what is on its way to the pantry until it is taken back', () => {
		const milk = line('milk', true)
		const clear: Sent<Change> = { change: { kind: 'clear', items: [milk] } }

		expect(shownList([milk, line('eggs')], [clear])).toMatchObject({
			items: [{ id: 'eggs' }],
			leaving: [{ id: 'milk' }],
		})

		const undo: Sent<Change> = {
			change: {
				kind: 'restore',
				items: [milk],
				undo: { lines: [], topped: [], made: [] },
			},
		}

		expect(shownList([milk], [clear, undo])).toMatchObject({
			items: [{ id: 'milk' }],
			leaving: [],
		})
	})
})
