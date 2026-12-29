import {
	boolean,
	foreignKey,
	index,
	primaryKey,
	snakeCase,
	text,
	timestamp,
} from 'drizzle-orm/pg-core'

import { user } from './auth'
import { recipes } from './recipes'

export const cookingProgress = snakeCase.table(
	'cooking_progress',
	{
		userId: text().notNull(),
		recipeId: text().notNull(),
		active: boolean().notNull(),
		checked: text().array().notNull(),
		content: text().notNull(),
		startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp({ withTimezone: true }).notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.recipeId] }),
		foreignKey({ columns: [table.userId], foreignColumns: [user.id] }).onDelete(
			'cascade',
		),
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
		}).onDelete('cascade'),
	],
)

// The recipes a cook is shopping for and means to make: in progress from the
// first food sent to the list until it's cooked or dropped. What they skip
// for one holds while it's there, and is gone with it, so next time's cook
// starts over.
export const cookPlans = snakeCase.table(
	'cook_plans',
	{
		userId: text().notNull(),
		recipeId: text().notNull(),
		skipped: text().array().notNull(),
		plannedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.recipeId] }),
		foreignKey({ columns: [table.userId], foreignColumns: [user.id] }).onDelete(
			'cascade',
		),
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
		}).onDelete('cascade'),
	],
)

// Every meal cooked, for the log on home: written when a recipe is done, and
// taken back with it.
export const cookedMeals = snakeCase.table(
	'cooked_meals',
	{
		id: text().primaryKey(),
		userId: text().notNull(),
		recipeId: text().notNull(),
		cookedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('cooked_meals_user_cooked_idx').on(table.userId, table.cookedAt),
		foreignKey({ columns: [table.userId], foreignColumns: [user.id] }).onDelete(
			'cascade',
		),
		foreignKey({
			columns: [table.recipeId],
			foreignColumns: [recipes.id],
		}).onDelete('cascade'),
	],
)
