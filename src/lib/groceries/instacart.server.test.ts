import { describe, expect, test, vi } from 'vite-plus/test'
import { z } from 'zod'

import {
	createInstacartShoppingList,
	InstacartError,
	instacartShoppingList,
	toInstacartLineItem,
} from './instacart'

const config = { apiKey: 'keys.test', baseUrl: 'https://instacart.test' }

const link = 'https://customers.dev.instacart.tools/store/shopping_lists/123'

// Instacart, answering as its docs say it does.
function answering(status: number, body: string) {
	return vi.fn<typeof fetch>(async () => new Response(body, { status }))
}

describe('toInstacartLineItem', () => {
	test('searches for the food and counts it in the units Instacart knows', () => {
		expect(toInstacartLineItem({ text: '2 lb short ribs' })).toEqual({
			name: 'short ribs',
			display_text: '2 lb short ribs',
			line_item_measurements: [{ quantity: 2, unit: 'pound' }],
		})
		expect(toInstacartLineItem({ text: '3 onions' })).toEqual({
			name: 'onions',
			display_text: '3 onions',
			line_item_measurements: [{ quantity: 3, unit: 'each' }],
		})
		expect(toInstacartLineItem({ text: '1 bunch cilantro' })).toMatchObject({
			name: 'cilantro',
			line_item_measurements: [{ quantity: 1, unit: 'bunch' }],
		})
	})

	test('reads a unit however the line spells it', () => {
		expect(toInstacartLineItem({ text: '2 tbs butter' })).toEqual({
			name: 'butter',
			display_text: '2 tbs butter',
			line_item_measurements: [{ quantity: 2, unit: 'tablespoon' }],
		})
	})

	test('counts eggs by the egg and a container Instacart has no unit for by the piece', () => {
		expect(toInstacartLineItem({ text: '1 dozen eggs' })).toMatchObject({
			name: 'eggs',
			line_item_measurements: [{ quantity: 12, unit: 'each' }],
		})
		expect(toInstacartLineItem({ text: '2 jars salsa' })).toMatchObject({
			name: 'salsa',
			line_item_measurements: [{ quantity: 2, unit: 'each' }],
		})
	})

	test('leaves a line with no amount to Instacart, and keeps the brand', () => {
		expect(
			toInstacartLineItem({ text: 'whole milk', brand: 'Horizon' }),
		).toEqual({
			name: 'whole milk',
			filters: { brand_filters: ['Horizon'] },
		})
	})
})

describe('createInstacartShoppingList', () => {
	test('posts the list with the key and answers the page it makes', async () => {
		const fetchImpl = answering(
			200,
			JSON.stringify({ products_link_url: link }),
		)

		await expect(
			createInstacartShoppingList(
				config,
				{
					title: 'cocochef groceries',
					lines: [{ text: '3 onions' }, { text: 'butter', brand: 'Kerrygold' }],
				},
				fetchImpl,
			),
		).resolves.toBe(link)

		const [url, init] = fetchImpl.mock.calls[0]!

		expect(url).toStrictEqual(
			new URL('https://instacart.test/idp/v1/products/products_link'),
		)
		expect(init?.method).toBe('POST')
		expect(new Headers(init?.headers).get('authorization')).toBe(
			'Bearer keys.test',
		)

		const body = instacartShoppingList.parse(
			JSON.parse(z.string().parse(init?.body)),
		)

		expect(body).toMatchObject({
			title: 'cocochef groceries',
			link_type: 'shopping_list',
			line_items: [
				{ name: 'onions' },
				{ name: 'butter', filters: { brand_filters: ['Kerrygold'] } },
			],
		})
		expect(body.expires_in).toBeLessThanOrEqual(365)
	})

	test('says plainly when Instacart refuses, and never shows the key', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {})

		const refused = answering(
			401,
			JSON.stringify({
				error: { message: 'Unauthorized', code: 1001 },
				meta: {},
			}),
		)

		const sent = createInstacartShoppingList(
			config,
			{ title: 'groceries', lines: [{ text: 'milk' }] },
			refused,
		)

		await expect(sent).rejects.toBeInstanceOf(InstacartError)
		await expect(sent).rejects.toThrow("instacart couldn't make the list")
		expect(error.mock.calls.flat().join(' ')).not.toContain('keys.test')

		await expect(
			createInstacartShoppingList(
				config,
				{ title: 'groceries', lines: [{ text: 'milk' }] },
				answering(
					429,
					JSON.stringify({ error: { message: 'Too many', code: 2003 } }),
				),
			),
		).rejects.toThrow('instacart is busy')

		error.mockRestore()
	})

	test('refuses an answer with no link, and a network that never answers', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {})

		await expect(
			createInstacartShoppingList(
				config,
				{ title: 'groceries', lines: [{ text: 'milk' }] },
				answering(200, JSON.stringify({ url: link })),
			),
		).rejects.toBeInstanceOf(InstacartError)

		await expect(
			createInstacartShoppingList(
				config,
				{ title: 'groceries', lines: [{ text: 'milk' }] },
				vi.fn<typeof fetch>(async () => {
					throw new TypeError('fetch failed')
				}),
			),
		).rejects.toThrow("couldn't reach instacart")

		error.mockRestore()
	})
})
