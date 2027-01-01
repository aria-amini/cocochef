import { pantryFields } from '@cocochef/shared/pantry/input'
import { pantryBulkMax } from '@cocochef/shared/pantry/model'
import { createInsertSchema } from 'drizzle-orm/zod'
import { z } from 'zod'

import { pantryItems } from '@/db/schema'

export const insertPantryItem = createInsertSchema(
	pantryItems,
	pantryFields,
).pick({
	name: true,
	level: true,
	quantity: true,
	category: true,
	spriteKey: true,
	brand: true,
})

export const insertPantryItems = z
	.array(insertPantryItem)
	.min(1)
	.max(pantryBulkMax)
