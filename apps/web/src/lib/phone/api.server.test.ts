import { DrizzleQueryError } from 'drizzle-orm'
import { fromJSON } from 'seroval'
import { describe, expect, test, vi } from 'vite-plus/test'

import { answerPhone } from './api.server'

const checkedAt = new Date('2026-12-27T12:00:00Z')

vi.mock('@/lib/groceries/server', async (importOriginal) => ({
	...(await importOriginal()),
	listGroceries: async () => [{ text: '2 onions', checkedAt }],
	clearCheckedGroceries: async () => {
		throw new DrizzleQueryError('select secrets', [])
	},
	renameGrocery: async ({ data }: { data: { text: string } }) => {
		throw new Error(`no ${data.text}`)
	},
}))

const ask = (path: string, body = '{}') =>
	answerPhone(
		new Request(`http://localhost/api/v1/${path}`, { method: 'POST', body }),
		path,
	)

describe('the phone app’s API', () => {
	test('answers with what the function did, dates and all', async () => {
		const response = await ask('groceries/listGroceries')

		expect(fromJSON(await response.json())).toEqual([
			{ text: '2 onions', checkedAt },
		])
	})

	test('hands the input over, and says what went wrong', async () => {
		const response = await ask(
			'groceries/renameGrocery',
			'{"data":{"text":"leeks"}}',
		)

		expect(response.status).toBe(500)
		expect(await response.json()).toEqual({ error: 'no leeks' })
	})

	test('keeps a failed query to itself', async () => {
		const response = await ask('groceries/clearCheckedGroceries')

		expect(response.status).toBe(500)
		expect(await response.json()).toEqual({ error: 'something went wrong' })
	})

	test('refuses a body that is not a call', async () => {
		expect((await ask('groceries/listGroceries', 'nonsense')).status).toBe(400)
	})

	// Helpers for other server code take a user's id on trust, so reaching one
	// would open every kitchen.
	test.for([
		'pantry/pantryWithShelf',
		'recipes/readRecipe',
		'groceries/constructor',
		'__proto__/toString',
		'groceries',
		'',
	])('never reaches %s', async (path) => {
		expect((await ask(path)).status).toBe(404)
	})
})
