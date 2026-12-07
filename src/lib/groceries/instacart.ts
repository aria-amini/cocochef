import { z } from 'zod'

import {
	abbreviateUnits,
	amountOf,
	ingredientSubject,
} from '@/lib/recipes/ingredient-line'

// Instacart's shopping list page: cocochef hands over what's left to buy and
// gets back a link. Picking a store, filling the cart and paying all happen on
// Instacart; nothing here places an order.
// https://docs.instacart.com/developer_platform_api/api/products/create_shopping_list_page

// ===== The request and its answer =====

const measurement = z.object({
	quantity: z.number().positive(),
	unit: z.string().min(1),
})

export const instacartLineItem = z.object({
	// What Instacart searches its catalog for.
	name: z.string().min(1),
	// The line as the cook wrote it, shown instead of the name.
	display_text: z.string().min(1).optional(),
	line_item_measurements: z.array(measurement).min(1).optional(),
	filters: z
		.object({ brand_filters: z.array(z.string().min(1)).min(1) })
		.optional(),
})

export type InstacartLineItem = z.infer<typeof instacartLineItem>

export const instacartShoppingList = z.object({
	title: z.string().min(1),
	link_type: z.literal('shopping_list'),
	// Days the page stays up; Instacart allows a year at most.
	expires_in: z.number().int().min(1).max(365),
	line_items: z.array(instacartLineItem).min(1),
})

export const instacartLink = z.object({ products_link_url: z.url() })

// What Instacart says when it refuses, single or many.
const instacartError = z.object({
	error: z.object({ message: z.string() }),
})

// ===== Lines as Instacart counts them =====

// cocochef's units as Instacart names them. A container Instacart has no unit
// for (a jar, a bottle, a carton) is counted: "2 jars salsa" is 2 salsas.
const instacartUnits = new Map([
	['', 'each'],
	['g', 'gram'],
	['kg', 'kilogram'],
	['oz', 'ounce'],
	['lb', 'pound'],
	['ml', 'milliliter'],
	['l', 'liter'],
	['cup', 'cup'],
	['tbsp', 'tablespoon'],
	['tsp', 'teaspoon'],
	['gallon', 'gallon'],
	['can', 'can'],
	['bunch', 'bunch'],
	['head', 'head'],
	['pack', 'package'],
	['jar', 'each'],
	['bottle', 'each'],
	['bag', 'each'],
	['box', 'each'],
	['carton', 'each'],
])

// One grocery line as an Instacart line item: the food to search for, how much
// of it, and the brand the cook keeps. An amount Instacart can't count in (a
// pinch, a clove) is left to the shown text.
export function toInstacartLineItem(line: {
	text: string
	brand?: string | null | undefined
}): InstacartLineItem {
	const text = line.text.trim()
	// Read with its units spelled one way: "2 tbs butter" is 2 tbsp.
	const read = abbreviateUnits(text)
	const amount = amountOf(read)
	const name = ingredientSubject(read) || text

	const measured =
		amount && amount.unit === 'dozen'
			? { quantity: amount.quantity * 12, unit: 'each' }
			: amount && instacartUnits.has(amount.unit)
				? { quantity: amount.quantity, unit: instacartUnits.get(amount.unit)! }
				: undefined

	const item: InstacartLineItem = { name }

	if (text !== name) item.display_text = text

	if (measured && measured.quantity > 0)
		item.line_item_measurements = [measured]

	if (line.brand) item.filters = { brand_filters: [line.brand] }

	return item
}

// ===== The call =====

export type InstacartConfig = {
	apiKey: string
	// Development keys work against Instacart's sandbox, production keys
	// against https://connect.instacart.com.
	baseUrl: string
}

// Long enough to come back to before the next shop, short enough not to
// litter: the list moves on within a week or two.
const expiresInDays = 30

const requestTimeoutMs = 15_000

export class InstacartError extends Error {}

// Makes the shopping list page and answers its link. Throws InstacartError
// with a message fit for the cook when Instacart refuses or can't be reached;
// the key never goes into a message.
export async function createInstacartShoppingList(
	config: InstacartConfig,
	list: {
		title: string
		lines: { text: string; brand?: string | null | undefined }[]
	},
	fetchImpl: typeof fetch = fetch,
) {
	const body = instacartShoppingList.parse({
		title: list.title,
		link_type: 'shopping_list',
		expires_in: expiresInDays,
		line_items: list.lines.map(toInstacartLineItem),
	})

	let response: Response

	try {
		response = await fetchImpl(
			new URL('/idp/v1/products/products_link', config.baseUrl),
			{
				method: 'POST',
				headers: {
					Accept: 'application/json',
					'Content-Type': 'application/json',
					Authorization: `Bearer ${config.apiKey}`,
				},
				body: JSON.stringify(body),
				signal: AbortSignal.timeout(requestTimeoutMs),
			},
		)
	} catch {
		throw new InstacartError("couldn't reach instacart. try again.")
	}

	const answer: unknown = await response.json().catch(() => undefined)

	if (!response.ok) {
		const refused = instacartError.safeParse(answer)

		console.error(
			`instacart: shopping list failed with ${response.status}${refused.success ? `: ${refused.data.error.message}` : ''}`,
		)

		throw new InstacartError(
			response.status === 429
				? 'instacart is busy. try again in a minute.'
				: "instacart couldn't make the list. try again.",
		)
	}

	const link = instacartLink.safeParse(answer)

	if (!link.success) {
		console.error('instacart: shopping list answer had no link')

		throw new InstacartError("instacart couldn't make the list. try again.")
	}

	return link.data.products_link_url
}
