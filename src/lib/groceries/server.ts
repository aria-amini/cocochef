import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { z } from 'zod'

import { serverEnv as env } from '@/env.server'
import { getAccountId, requireAccountId } from '@/lib/auth/session'
import { pantryBrand, pantryLevels } from '@/lib/pantry/model'
import { sharedGroceriesInput } from '@/lib/sharing/schema'

import { createInstacartShoppingList, InstacartError } from './instacart'
import { groceryFields, groceryInputs } from './model'
import {
	addGroceriesForUser,
	clearCheckedGroceriesForUser,
	countWaitingGroceriesForUser,
	deleteGroceryForUser,
	leaveGroceryForUser,
	listGroceriesForUser,
	recipeLinesForUser,
	renameGroceryForUser,
	restoreCartForUser,
	setGroceryBrandForUser,
	setGroceryCheckedForUser,
} from './repository'
import {
	getGroceryShareForUser,
	readSharedGroceries,
	shareGroceriesForUser,
	stopSharingGroceriesForUser,
} from './sharing'

const itemId = z.object({ id: z.string().min(1) })

// The list, or null for a visitor, who has none to keep until they sign up.
export const listGroceries = createServerFn({ method: 'GET' }).handler(
	async () => {
		const accountId = await getAccountId()

		return accountId ? listGroceriesForUser(accountId) : null
	},
)

// What the nav's badge shows on every page. A visitor has nothing to buy.
export const countWaitingGroceries = createServerFn({ method: 'GET' }).handler(
	async () => {
		const accountId = await getAccountId()

		return accountId ? countWaitingGroceriesForUser(accountId) : 0
	},
)

export const addGroceries = createServerFn({ method: 'POST' })
	.validator(groceryInputs)
	.handler(async ({ data }) =>
		addGroceriesForUser(await requireAccountId('keep a grocery list'), data),
	)

export const setGroceryChecked = createServerFn({ method: 'POST' })
	.validator(itemId.extend({ checked: z.boolean() }))
	.handler(async ({ data }) =>
		setGroceryCheckedForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.checked,
		),
	)

export const renameGrocery = createServerFn({ method: 'POST' })
	.validator(itemId.extend({ text: groceryFields.text }))
	.handler(async ({ data }) =>
		renameGroceryForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.text,
		),
	)

export const setGroceryBrand = createServerFn({ method: 'POST' })
	.validator(itemId.extend({ brand: pantryBrand }))
	.handler(async ({ data }) =>
		setGroceryBrandForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.brand,
		),
	)

export const deleteGrocery = createServerFn({ method: 'POST' })
	.validator(itemId)
	.handler(async ({ data }) =>
		deleteGroceryForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
		),
	)

// One recipe's share taken off a line others still want.
export const leaveGrocery = createServerFn({ method: 'POST' })
	.validator(
		itemId.extend({ recipeId: z.string().min(1), text: groceryFields.text }),
	)
	.handler(async ({ data }) =>
		leaveGroceryForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.recipeId,
			data.text,
		),
	)

// Clears the cart, putting every ticked line away in the pantry.
export const clearCheckedGroceries = createServerFn({
	method: 'POST',
}).handler(async () =>
	clearCheckedGroceriesForUser(await requireAccountId('keep a grocery list')),
)

const putAway = z.object({
	lines: z
		.array(
			z.object({
				id: z.string().min(1),
				text: groceryFields.text,
				brand: pantryBrand.nullish(),
				recipes: z.array(z.string().min(1)).max(20),
				checkedAt: z.iso.datetime(),
				createdAt: z.iso.datetime(),
			}),
		)
		.max(500),
	topped: z
		.array(
			z.object({
				id: z.string().min(1),
				was: z.object({
					level: z.enum(pantryLevels),
					quantity: z.number().int().nullable(),
					confirmedAt: z.iso.datetime(),
					boughtAt: z.iso.datetime(),
					brand: pantryBrand.nullish(),
				}),
			}),
		)
		.max(500),
	made: z.array(z.string().min(1)).max(500),
})

// Takes a put-away back: the cart as it was, and the pantry as it stood.
export const restoreCart = createServerFn({ method: 'POST' })
	.validator(putAway)
	.handler(async ({ data }) =>
		restoreCartForUser(await requireAccountId('keep a grocery list'), data),
	)

// How many lines letting a recipe go would take off the list. A visitor has
// none.
export const recipeLinesGoing = createServerFn({ method: 'GET' })
	.validator(z.object({ recipeId: z.string().min(1) }))
	.handler(async ({ data }) => {
		const accountId = await getAccountId()

		return accountId
			? (await recipeLinesForUser(accountId, data.recipeId)).going.length
			: 0
	})

// The list's link, for its cook: null while it isn't shared.
export const getMyGroceryShare = createServerFn({ method: 'GET' }).handler(
	async () => {
		const accountId = await getAccountId()

		return accountId ? getGroceryShareForUser(accountId) : null
	},
)

export const shareGroceries = createServerFn({ method: 'POST' }).handler(
	async () =>
		shareGroceriesForUser(await requireAccountId('share a grocery list')),
)

export const stopSharingGroceries = createServerFn({ method: 'POST' }).handler(
	async () =>
		stopSharingGroceriesForUser(await requireAccountId('share a grocery list')),
)

// Anyone with the link can read it, so it is read fresh every time, never
// cached, and never passed on to a page it links to.
export const readGroceriesAt = createServerFn({ method: 'GET' })
	.validator(sharedGroceriesInput)
	.handler(async ({ data }) => {
		setResponseHeader('Cache-Control', 'private, no-store')
		setResponseHeader('Referrer-Policy', 'no-referrer')

		return readSharedGroceries(data.token, await getAccountId())
	})

// Instacart's key, or nothing while there isn't one: then the list offers no
// way to send it there.
function instacartConfig() {
	const apiKey = env.INSTACART_API_KEY

	return apiKey ? { apiKey, baseUrl: env.INSTACART_API_URL } : undefined
}

// Whether the list can go to Instacart. A visitor has no list to send.
export const canSendToInstacart = createServerFn({ method: 'GET' }).handler(
	async () => !!(await getAccountId()) && !!instacartConfig(),
)

// What's left to buy, as an Instacart shopping list page to pick a store and
// fill a cart from. Lines already in the cart are bought, so they stay home.
export const sendGroceriesToInstacart = createServerFn({
	method: 'POST',
}).handler(async () => {
	const accountId = await requireAccountId('send a grocery list')
	const config = instacartConfig()

	if (!config) throw new Error("instacart isn't set up here")

	const lines = (await listGroceriesForUser(accountId)).filter(
		(item) => !item.checkedAt,
	)

	if (!lines.length) throw new Error('nothing left to buy')

	try {
		return {
			url: await createInstacartShoppingList(config, {
				title: 'cocochef groceries',
				lines,
			}),
		}
	} catch (error) {
		// Instacart's own words stay in the log; the cook gets a plain one.
		throw error instanceof InstacartError
			? new Error(error.message)
			: new Error("instacart couldn't make the list. try again.")
	}
})
