import { groceryFields, groceryInputs } from '@cocochef/shared/groceries/input'
import { pantryBrand } from '@cocochef/shared/pantry/input'
import { pantryLevels } from '@cocochef/shared/pantry/model'
import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { z } from 'zod'

import { getDb } from '@/db/connection'
import { keepsForCook } from '@/lib/auth/guest'
import { getAccountId, requireAccountId } from '@/lib/auth/session'
import { sharedGroceriesInput } from '@/lib/sharing/list-address'

import {
	addGroceriesForUser,
	clearCheckedGroceriesForUser,
	clearGroceriesForUser,
	countWaitingGroceriesForUser,
	deleteGroceryForUser,
	joinGroceryForUser,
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
	.middleware([keepsForCook])
	.validator(groceryInputs)
	.handler(async ({ data }) =>
		addGroceriesForUser(await requireAccountId('keep a grocery list'), data),
	)

export const setGroceryChecked = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.validator(itemId.extend({ checked: z.boolean() }))
	.handler(async ({ data }) =>
		setGroceryCheckedForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.checked,
		),
	)

export const renameGrocery = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.validator(itemId.extend({ text: groceryFields.text }))
	.handler(async ({ data }) =>
		renameGroceryForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.text,
		),
	)

export const setGroceryBrand = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.validator(itemId.extend({ brand: pantryBrand }))
	.handler(async ({ data }) =>
		setGroceryBrandForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.brand,
		),
	)

export const deleteGrocery = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.validator(itemId)
	.handler(async ({ data }) =>
		deleteGroceryForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
		),
	)

// More recipes on a line that's there already, with enough on it for them all.
export const joinGrocery = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.validator(
		itemId.extend({
			recipeIds: z.array(z.string().min(1)).min(1).max(20),
			text: groceryFields.text,
		}),
	)
	.handler(async ({ data }) =>
		joinGroceryForUser(
			await requireAccountId('keep a grocery list'),
			data.id,
			data.recipeIds,
			data.text,
		),
	)

// One recipe's share taken off a line others still want.
export const leaveGrocery = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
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

// The lines the cook saw go. An installed app from before it was asked for says
// nothing, and clears them all.
const clearing = z
	.object({ ids: z.array(z.string().min(1)).max(2000) })
	.optional()

// Clears the cart, putting every ticked line away in the pantry.
export const clearCheckedGroceries = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.validator(clearing)
	.handler(async ({ data }) =>
		clearCheckedGroceriesForUser(
			await requireAccountId('keep a grocery list'),
			getDb(),
			data?.ids,
		),
	)

// Empties the list, ticked or not, and leaves the pantry alone.
export const clearGroceries = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.validator(clearing)
	.handler(async ({ data }) =>
		clearGroceriesForUser(
			await requireAccountId('keep a grocery list'),
			getDb(),
			data?.ids,
		),
	)

const putAway = z.object({
	lines: z
		.array(
			z.object({
				id: z.string().min(1),
				text: groceryFields.text,
				brand: pantryBrand.nullish(),
				recipes: z.array(z.string().min(1)).max(20),
				madeFor: z.array(z.string().min(1)).max(20).optional(),
				checkedAt: z.iso.datetime().nullable(),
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

// Takes a clear back: the lines as they were, and the pantry as it stood.
export const restoreCart = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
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

export const shareGroceries = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.handler(async () =>
		shareGroceriesForUser(await requireAccountId('share a grocery list')),
	)

export const stopSharingGroceries = createServerFn({ method: 'POST' })
	.middleware([keepsForCook])
	.handler(async () =>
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
