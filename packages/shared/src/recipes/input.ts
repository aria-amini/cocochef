import { z } from 'zod'

import { pantryCategories } from '../pantry/model'
import { recipeLinksMax, recipeNotesMax, recipeTitleMax } from './model'

// What the server takes a recipe as, apart from the model so that reading one
// doesn't load Zod.

// Publisher notes are kept as imported, including line breaks and empty checked markers.
export const recipeSourceNotes = z.string()

export const recipeImageUrl = z.url({ protocol: /^https?$/ }).max(500)

export const recipePhotoPath = z.string().regex(/^recipes\/[\w-]{1,150}$/)

const recipeFields = {
	title: z.string().trim().min(1).max(recipeTitleMax),
	imageUrl: recipeImageUrl,
	sourceUrl: z.url({ protocol: /^https?$/ }).max(2000),
	notes: z.string().trim().max(recipeNotesMax),
}

// More pages or videos for a recipe, beside the one it came from.
const recipeLinks = z.array(recipeFields.sourceUrl).max(recipeLinksMax)

const contentLines = z
	.array(z.string())
	.transform((lines) => lines.map((line) => line.trim()).filter(Boolean))

const ingredientCategories = z
	.record(z.string(), z.enum(pantryCategories))
	.optional()

export const recipeInput = z.object({
	title: recipeFields.title,
	imageUrl: z.preprocess(
		(value) => (value === '' ? undefined : value),
		z.union([recipeFields.imageUrl, recipePhotoPath]).optional(),
	),
	sourceUrl: recipeFields.sourceUrl.optional(),
	links: recipeLinks.optional(),
	finalized: z.boolean().optional(),
	notes: recipeFields.notes.optional().transform((notes) => notes || undefined),
	ingredients: contentLines.optional(),
	ingredientCategories,
	steps: contentLines.optional(),
})

export const recipeUpdateInput = z.object({
	id: z.string().min(1),
	title: recipeFields.title,
	// Omitted keeps the current photo; null removes it.
	imageUrl: z.union([recipeFields.imageUrl, recipePhotoPath]).nullish(),
	// Omitted keeps the link to where the recipe came from; null removes it.
	sourceUrl: recipeFields.sourceUrl.nullish(),
	// Omitted keeps the other links; empty removes them.
	links: recipeLinks.optional(),
	notes: recipeFields.notes.nullable().transform((notes) => notes || null),
	finalize: z.boolean().optional(),
	ingredients: contentLines,
	ingredientCategories,
	steps: contentLines,
})

export type RecipeUpdate = z.infer<typeof recipeUpdateInput>

// Everything the editor writes, before the recipe has an id.
export const recipeContentInput = recipeUpdateInput.omit({
	id: true,
	finalize: true,
})

export type RecipeContent = z.infer<typeof recipeContentInput>

export const recipeIdInput = z.object({ id: z.string().min(1) })

// A recipe let go of, and whether its foods waiting on the list go too.
// Put back after being taken off, a recipe comes with the notes kept on it.
export const recipeSaveInput = recipeIdInput.extend({
	notes: recipeFields.notes.optional(),
})

export const recipeRemovalInput = recipeIdInput.extend({
	groceries: z.boolean().optional(),
})
