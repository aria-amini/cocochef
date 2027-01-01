import { z } from 'zod'

import { pantryCategories, pantryLevels, pantryQuantityMax } from './model'

// What the server takes a pantry item as. Apart from the model so that pages,
// which only need its names and limits, don't load Zod.
export const pantryCount = z.number().int().min(0).max(pantryQuantityMax)

// A brand as the cook types it; left blank, there is none.
export const pantryBrand = z
	.string()
	.trim()
	.max(60)
	.transform((brand) => brand || null)

export const pantryFields = {
	name: z.string().trim().min(1).max(80),
	level: z.enum(pantryLevels).optional(),
	quantity: pantryCount.nullish(),
	category: z.enum(pantryCategories),
	spriteKey: z.string().trim().min(1).max(60).optional(),
	brand: pantryBrand.nullish(),
}

export const pantryItemInput = z.object(pantryFields)

export type PantryItemInput = z.infer<typeof pantryItemInput>
