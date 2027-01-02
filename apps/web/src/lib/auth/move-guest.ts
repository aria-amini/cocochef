import { and, eq, exists, gte, isNull, lt, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'

import { type Database, getDb } from '@/db/connection'
import {
	cookedMeals,
	cookingProgress,
	cookPlans,
	groceryItemRecipes,
	groceryItems,
	groceryShares,
	pantryItems,
	recipes,
	shelfRecipes,
	user,
} from '@/db/schema'

// Moves everything a guest made into the account they signed up or in with, and
// deletes the guest: all or none. Where the account already has the same thing, one
// of the two stays.
export async function moveGuest(
	guestId: string,
	accountId: string,
	database: Database = getDb(),
) {
	if (guestId === accountId) return

	await database.transaction(async (tx) => {
		// Something the guest is still saving, as from another tab, waits for this and
		// then fails, rather than being saved and deleted with them.
		await tx
			.select({ id: user.id })
			.from(user)
			.where(eq(user.id, guestId))
			.for('update')

		// A recipe on both shelves keeps the account's place, and its notes if it has any.
		const shelf = alias(shelfRecipes, 'guest_shelf')

		await tx
			.update(shelfRecipes)
			.set({
				notes: sql`coalesce(nullif(${shelfRecipes.notes}, ''), ${shelf.notes})`,
			})
			.from(shelf)
			.where(
				and(
					eq(shelfRecipes.userId, accountId),
					eq(shelf.userId, guestId),
					eq(shelf.recipeId, shelfRecipes.recipeId),
				),
			)

		const kept = alias(shelfRecipes, 'kept_shelf')

		await tx.delete(shelfRecipes).where(
			and(
				eq(shelfRecipes.userId, guestId),
				exists(
					tx
						.select()
						.from(kept)
						.where(
							and(
								eq(kept.userId, accountId),
								eq(kept.recipeId, shelfRecipes.recipeId),
							),
						),
				),
			),
		)

		// A food in both pantries is as it was last said to be.
		const food = alias(pantryItems, 'other_food')

		const sameFood = and(
			sql`lower(${food.name}) = lower(${pantryItems.name})`,
			sql`${food.brand} is not distinct from ${pantryItems.brand}`,
		)

		await tx.delete(pantryItems).where(
			or(
				and(
					eq(pantryItems.userId, guestId),
					exists(
						tx
							.select()
							.from(food)
							.where(
								and(
									eq(food.userId, accountId),
									sameFood,
									gte(food.confirmedAt, pantryItems.confirmedAt),
								),
							),
					),
				),
				and(
					eq(pantryItems.userId, accountId),
					exists(
						tx
							.select()
							.from(food)
							.where(
								and(
									eq(food.userId, guestId),
									sameFood,
									lt(pantryItems.confirmedAt, food.confirmedAt),
								),
							),
					),
				),
			),
		)

		// A line still to buy on both lists is one line, for the recipes of both.
		const line = alias(groceryItems, 'account_line')

		const sameLine = and(
			eq(groceryItems.userId, guestId),
			eq(line.userId, accountId),
			isNull(groceryItems.checkedAt),
			isNull(line.checkedAt),
			sql`lower(${line.text}) = lower(${groceryItems.text})`,
		)

		await tx
			.insert(groceryItemRecipes)
			.select(
				tx
					.select({
						itemId: line.id,
						recipeId: groceryItemRecipes.recipeId,
						// The account's line was there without it.
						made: sql<boolean>`false`.as('made'),
					})
					.from(groceryItemRecipes)
					.innerJoin(
						groceryItems,
						eq(groceryItems.id, groceryItemRecipes.itemId),
					)
					.innerJoin(line, sameLine),
			)
			.onConflictDoNothing()

		await tx
			.delete(groceryItems)
			.where(
				and(
					eq(groceryItems.userId, guestId),
					exists(tx.select().from(line).where(sameLine)),
				),
			)

		// A recipe on both stoves is where it was last left off.
		const stove = alias(cookingProgress, 'other_stove')

		await tx.delete(cookingProgress).where(
			or(
				and(
					eq(cookingProgress.userId, guestId),
					exists(
						tx
							.select()
							.from(stove)
							.where(
								and(
									eq(stove.userId, accountId),
									eq(stove.recipeId, cookingProgress.recipeId),
									gte(stove.updatedAt, cookingProgress.updatedAt),
								),
							),
					),
				),
				and(
					eq(cookingProgress.userId, accountId),
					exists(
						tx
							.select()
							.from(stove)
							.where(
								and(
									eq(stove.userId, guestId),
									eq(stove.recipeId, cookingProgress.recipeId),
									lt(cookingProgress.updatedAt, stove.updatedAt),
								),
							),
					),
				),
			),
		)

		const plan = alias(cookPlans, 'account_plan')

		await tx.delete(cookPlans).where(
			and(
				eq(cookPlans.userId, guestId),
				exists(
					tx
						.select()
						.from(plan)
						.where(
							and(
								eq(plan.userId, accountId),
								eq(plan.recipeId, cookPlans.recipeId),
							),
						),
				),
			),
		)

		// An account's list has one link at most, and its own stays.
		const share = alias(groceryShares, 'account_share')

		await tx
			.delete(groceryShares)
			.where(
				and(
					eq(groceryShares.userId, guestId),
					exists(tx.select().from(share).where(eq(share.userId, accountId))),
				),
			)

		for (const table of [
			recipes,
			shelfRecipes,
			pantryItems,
			groceryItems,
			cookingProgress,
			cookPlans,
			cookedMeals,
			groceryShares,
		])
			await tx
				.update(table)
				.set({ userId: accountId })
				.where(eq(table.userId, guestId))

		await tx.delete(user).where(eq(user.id, guestId))
	})
}
