import { z } from 'zod'

import { pantryBrand } from '../pantry/input'
import { groceryTextMax } from './model'

const groceryBulkMax = 100

// What the server takes a line as, apart from the model as the pantry's is.
export const groceryFields = {
	// Set by a list that shows the item before the server has it, so a tick
	// or rename right after adding reaches the same row.
	id: z.uuid().optional(),
	text: z.string().trim().min(1).max(groceryTextMax),
	// The recipes asking for it, so the list can say what each is for.
	recipeIds: z.array(z.string().min(1)).max(20).optional(),
	// Left out, the line takes the brand of the pantry item for its food.
	brand: pantryBrand.nullish(),
}

const groceryInput = z.object(groceryFields)

export type GroceryInput = z.infer<typeof groceryInput>

export const groceryInputs = z.array(groceryInput).min(1).max(groceryBulkMax)
