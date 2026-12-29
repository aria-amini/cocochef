import { pantryCategories } from '@cocochef/shared/pantry/model'
import { isNull } from 'drizzle-orm'
import {
	date,
	foreignKey,
	index,
	integer,
	primaryKey,
	real,
	snakeCase,
	text,
	timestamp,
	uniqueIndex,
} from 'drizzle-orm/pg-core'

import { user } from './auth'

// `raw` is the display truth — quantity/unit/name/note are populated later by
// heuristic parsing, are parse-time only, and are currently not persisted.
export type RecipeIngredient = {
	raw: string
	quantity?: number | null
	unit?: string | null
	name?: string | null
	note?: string | null
}

// One recipe, shared by everyone who saves it. A recipe from the web has no
// owner and one row per page; a recipe someone writes, or a copy they edit, is
// theirs alone. Who saved what lives in `shelfRecipes`.
export const recipes = snakeCase.table(
	'recipes',
	{
		id: text().primaryKey(),
		// The writer; null for a shared recipe from the web.
		userId: text(),
		// The recipe this one was copied from to be edited.
		forkedFromId: text(),
		title: text().notNull(),
		imageUrl: text(),
		sourceUrl: text(),
		// More pages or videos for it beyond the one it came from, in order.
		links: text().array().notNull().default([]),
		// Publisher's recipe-card notes, separate from each cook's private notes.
		sourceNotes: text(),
		servings: integer(),
		totalMinutes: integer(),
		// The part of the time spent preparing, hands on, when the page says.
		prepMinutes: integer(),
		// What the page's readers said of it, when it says: the average star
		// rating, how many rated it, and how many comments it has.
		ratingValue: real(),
		ratingCount: integer(),
		commentCount: integer(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		// Null while a written recipe is still a draft.
		finalizedAt: timestamp({ withTimezone: true }),
	},
	(table) => [
		index('recipes_user_id_index').on(table.userId),
		uniqueIndex('recipes_shared_source_url_index')
			.on(table.sourceUrl)
			.where(isNull(table.userId)),
		foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: 'recipes_user_id_fk',
		}).onDelete('cascade'),
		foreignKey({
			columns: [table.forkedFromId],
			foreignColumns: [table.id],
			name: 'recipes_forked_from_id_fk',
		}).onDelete('set null'),
	],
)

// What is known of the page a shared recipe came from: when it says it first
// ran, and when its ratings were last read.
export const recipePages = snakeCase.table(
	'recipe_pages',
	{
		recipeId: text().primaryKey(),
		publishedAt: timestamp({ withTimezone: true }),
		ratingsReadAt: timestamp({ withTimezone: true }),
	},
	(table) => [
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
			name: 'recipe_pages_recipe_id_fk',
		}).onDelete('cascade'),
	],
)

// How many had rated a shared recipe on each day its page was read, so what is
// growing now can be told from what has long been popular.
export const recipeRatingCounts = snakeCase.table(
	'recipe_rating_counts',
	{
		recipeId: text().notNull(),
		readOn: date().notNull(),
		count: integer().notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.recipeId, table.readOn] }),
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
			name: 'recipe_rating_counts_recipe_id_fk',
		}).onDelete('cascade'),
	],
)

// A recipe on someone's shelf, with what is theirs about it: their notes.
export const shelfRecipes = snakeCase.table(
	'shelf_recipes',
	{
		id: text().primaryKey(),
		userId: text().notNull(),
		recipeId: text().notNull(),
		notes: text(),
		addedAt: timestamp({ withTimezone: true }).notNull(),
	},
	(table) => [
		uniqueIndex('shelf_recipes_user_recipe_index').on(
			table.userId,
			table.recipeId,
		),
		index('shelf_recipes_recipe_id_index').on(table.recipeId),
		foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: 'shelf_recipes_user_id_fk',
		}).onDelete('cascade'),
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
			name: 'shelf_recipes_recipe_id_fk',
		}).onDelete('cascade'),
	],
)

export const recipeIngredients = snakeCase.table(
	'recipe_ingredients',
	{
		id: text().primaryKey(),
		recipeId: text().notNull(),
		position: integer().notNull(),
		text: text().notNull(),
		// The cook's own grouping; null leaves the guess from the line's food.
		category: text({ enum: pantryCategories }),
	},
	(table) => [
		index('recipe_ingredients_recipe_id_index').on(table.recipeId),
		// Search matches words anywhere in a line (`ilike '%word%'`); trigrams
		// let it read only the lines that hold them. Names need no index: the
		// planner scans recipes either way.
		index('recipe_ingredients_text_trgm_index').using(
			'gin',
			table.text.op('gin_trgm_ops'),
		),
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
			name: 'recipe_ingredients_recipe_id_fk',
		}).onDelete('cascade'),
	],
)

export const recipeSteps = snakeCase.table(
	'recipe_steps',
	{
		id: text().primaryKey(),
		recipeId: text().notNull(),
		position: integer().notNull(),
		text: text().notNull(),
	},
	(table) => [
		index('recipe_steps_recipe_id_index').on(table.recipeId),
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
			name: 'recipe_steps_recipe_id_fk',
		}).onDelete('cascade'),
	],
)
