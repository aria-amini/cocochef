import { and, countDistinct, eq, gt, isNotNull, isNull } from 'drizzle-orm'

import { getDb, type Database } from '@/db/connection'
import {
	cookedMeals,
	groceryItems,
	oauthConsent,
	pantryItems,
	recipes,
	recipeShares,
	session,
	shelfRecipes,
	user,
} from '@/db/schema'

// What the admin page shows. Only totals ever leave here: no names, emails,
// titles or ids, and nothing split up by person. People are those with an account;
// what guests keep is in the rest.
export async function countEverything(
	now = new Date(),
	database: Database = getDb(),
) {
	const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

	const distinctCooks = async (
		table: typeof session | typeof cookedMeals,
		since: typeof session.updatedAt | typeof cookedMeals.cookedAt,
	) => {
		const [row] = await database
			.select({ cooks: countDistinct(table.userId) })
			.from(table)
			.innerJoin(user, eq(user.id, table.userId))
			.where(and(eq(user.isAnonymous, false), gt(since, weekAgo)))

		return row?.cooks ?? 0
	}

	const [
		people,
		newThisWeek,
		visitedThisWeek,
		catalogue,
		written,
		saved,
		shared,
		cooked,
		cookedThisWeek,
		cookingThisWeek,
		pantry,
		groceries,
		agents,
	] = await Promise.all([
		database.$count(user, eq(user.isAnonymous, false)),
		database.$count(
			user,
			and(eq(user.isAnonymous, false), gt(user.createdAt, weekAgo)),
		),
		// A visit renews its session at most once a day, which is close enough.
		distinctCooks(session, session.updatedAt),
		database.$count(recipes, isNull(recipes.userId)),
		database.$count(recipes, isNotNull(recipes.userId)),
		database.$count(shelfRecipes),
		database.$count(recipeShares, eq(recipeShares.visibility, 'public')),
		database.$count(cookedMeals),
		database.$count(cookedMeals, gt(cookedMeals.cookedAt, weekAgo)),
		distinctCooks(cookedMeals, cookedMeals.cookedAt),
		database.$count(pantryItems),
		database.$count(groceryItems),
		database.$count(oauthConsent),
	])

	return {
		people: { total: people, newThisWeek, visitedThisWeek },
		recipes: { catalogue, written, saved, shared },
		cooking: { cooked, cookedThisWeek, cookingThisWeek },
		kitchens: { pantry, groceries, agents },
	}
}
