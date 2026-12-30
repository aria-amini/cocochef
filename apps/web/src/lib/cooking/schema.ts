import { groceryFields } from '@cocochef/shared/groceries/model'
import { pantryBrand } from '@cocochef/shared/pantry/model'
import { createSelectSchema } from 'drizzle-orm/zod'
import { z } from 'zod'

import { cookingProgress, cookPlans, pantryItems } from '@/db/schema'

export const cookingId = createSelectSchema(cookingProgress).pick({
	recipeId: true,
})

export const cookingCommand = cookingId
	.extend({
		action: z.enum(['start', 'pause', 'finish', 'check']),
		item: z
			.string()
			.regex(/^[is]\d+$/)
			.optional(),
		done: z.boolean().optional(),
	})
	.refine(
		(value) =>
			value.action !== 'check' ||
			(value.item !== undefined && value.done !== undefined),
		'A check needs an item and its state',
	)

export type CookingCommand = z.infer<typeof cookingCommand>

// What the list gave up with a recipe, to give it back.
const letGo = z.object({
	lines: z
		.array(
			z.object({
				id: z.string().min(1),
				text: groceryFields.text,
				brand: pantryBrand.nullable(),
				createdAt: z.iso.datetime(),
				// In the cart when it went.
				checkedAt: z.iso.datetime().nullish(),
				made: z.boolean().optional(),
			}),
		)
		.max(500),
	marks: z
		.array(z.object({ id: z.string().min(1), made: z.boolean() }))
		.max(500),
})

// Off what's in progress. Its groceries go with it when asked: an app from
// before they did can't bring them back.
export const dropPlanInput = cookingId.extend({
	groceries: z.boolean().optional(),
})

const recipeLine = z.string().max(500)

// A recipe put in progress, with the foods skipped for it. Taken back, it keeps
// the day it went on.
export const cookPlanInput = createSelectSchema(cookPlans)
	.pick({ recipeId: true })
	.extend({
		skipped: z.array(recipeLine).max(200),
		plannedAt: z.coerce.date().optional(),
		// Put back with the groceries it was taken off with.
		groceries: letGo.optional(),
	})

// Cooked: the fresh food used up goes out, by its pantry item, or by its
// grocery line when it's still in the cart.
export const finishCookInput = cookingId.extend({
	usedUp: z.array(z.string().min(1)).max(200),
	fromCart: z.array(z.string().min(1)).max(200).optional(),
})

// How a pantry item stood before cooking used it up.
const usedUpItem = createSelectSchema(pantryItems).pick({
	id: true,
	level: true,
	quantity: true,
	confirmedAt: true,
	boughtAt: true,
})

// What cooking changed, to change it back: the plan as it was, and the
// food marked out.
export const unfinishCookInput = cookingId.extend({
	// When the cook was finished, so only food it left as it was comes back.
	finishedAt: z.coerce.date(),
	// The meal it was kept as.
	mealId: z.string().min(1).optional(),
	plan: cookPlanInput.omit({ recipeId: true, groceries: true }).nullable(),
	groceries: letGo.optional(),
	items: z
		.array(
			usedUpItem.extend({
				confirmedAt: z.coerce.date(),
				boughtAt: z.coerce.date(),
			}),
		)
		.max(200),
})

export type CookPlanInput = z.infer<typeof cookPlanInput>

export type FinishCookInput = z.infer<typeof finishCookInput>

export type UnfinishCookInput = z.infer<typeof unfinishCookInput>
