import { randomUUID } from 'node:crypto'

import {
	and,
	asc,
	count,
	desc,
	eq,
	inArray,
	isNotNull,
	isNull,
	or,
	sql,
} from 'drizzle-orm'

import { type Database, getDb, type Queryable } from '@/db/connection'
import {
	cookedMeals,
	cookingProgress,
	cookPlans,
	pantryItems,
	recipes,
	shelfRecipes,
} from '@/db/schema'
import {
	clearCheckedGroceriesForUser,
	letGoOfRecipeForUser,
	takeUpRecipeForUser,
} from '@/lib/groceries/repository'
import {
	getRecipeForUser,
	ingredientLinesFor,
	stepLinesFor,
	visibleTo,
} from '@/lib/recipes/repository'

import { listActiveCookingForUser, updateCookingForUser } from './repository'
import {
	cookPlanInput,
	type CookPlanInput,
	finishCookInput,
	type FinishCookInput,
	unfinishCookInput,
	type UnfinishCookInput,
} from './schema'

const planOf = (userId: string, recipeId: string) =>
	and(eq(cookPlans.userId, userId), eq(cookPlans.recipeId, recipeId))

// What's skipped for a recipe in progress, or null when it isn't.
export async function getPlanForUser(
	userId: string,
	recipeId: string,
	database: Database = getDb(),
) {
	const [plan] = await database
		.select({ skipped: cookPlans.skipped, plannedAt: cookPlans.plannedAt })
		.from(cookPlans)
		.where(planOf(userId, recipeId))

	return plan ?? null
}

// A meal over, or not happening: what was ticked off for it goes too.
const clearTicks = (query: Queryable, userId: string, recipeId: string) =>
	query
		.delete(cookingProgress)
		.where(
			and(
				eq(cookingProgress.userId, userId),
				eq(cookingProgress.recipeId, recipeId),
			),
		)

// The recipes in progress, newest first, each with what's skipped for it.
export async function plansForUser(
	userId: string,
	database: Database = getDb(),
) {
	return database
		.select({ recipeId: cookPlans.recipeId, skipped: cookPlans.skipped })
		.from(cookPlans)
		.innerJoin(recipes, eq(recipes.id, cookPlans.recipeId))
		.where(and(eq(cookPlans.userId, userId), visibleTo(userId, database)))
		.orderBy(desc(cookPlans.plannedAt))
}

// The recipes in progress, newest first: for home to know before its list
// loads, and the shelf to put them first.
export async function planIdsForUser(
	userId: string,
	database: Database = getDb(),
) {
	const plans = await plansForUser(userId, database)

	return plans.map((plan) => plan.recipeId)
}

// Everything in progress, newest first, each with the recipe as the cook
// can still read it: one since taken away is left off.
export async function listInProgressForUser(
	userId: string,
	database: Database = getDb(),
) {
	const plans = await database
		.select({
			recipeId: cookPlans.recipeId,
			skipped: cookPlans.skipped,
			plannedAt: cookPlans.plannedAt,
			title: recipes.title,
			imageUrl: recipes.imageUrl,
			sourceUrl: recipes.sourceUrl,
		})
		.from(cookPlans)
		.innerJoin(recipes, eq(recipes.id, cookPlans.recipeId))
		.where(and(eq(cookPlans.userId, userId), visibleTo(userId, database)))
		.orderBy(desc(cookPlans.plannedAt))

	const ids = plans.map((plan) => plan.recipeId)

	const [lines, steps, active] = await Promise.all([
		ingredientLinesFor(ids, database),
		stepLinesFor(ids, database),
		ids.length ? listActiveCookingForUser(userId, database) : [],
	])

	return plans.map((plan) => ({
		...plan,
		ingredients: lines.get(plan.recipeId) ?? [],
		steps: steps.get(plan.recipeId) ?? [],
		cooking: active.some((session) => session.recipeId === plan.recipeId),
	}))
}

// In progress, or back in progress as it was.
async function putInProgress(
	query: Queryable,
	userId: string,
	plan: { recipeId: string; skipped: string[]; plannedAt: Date },
) {
	const [stored] = await query
		.insert(cookPlans)
		.values({ userId, ...plan })
		.onConflictDoUpdate({
			target: [cookPlans.userId, cookPlans.recipeId],
			set: { skipped: plan.skipped, plannedAt: plan.plannedAt },
		})
		.returning({ skipped: cookPlans.skipped, plannedAt: cookPlans.plannedAt })

	return stored ?? null
}

// In progress, with what's skipped for it now. Saved again, it's fresh again:
// the cook still means to make it.
export async function planCookForUser(
	userId: string,
	input: CookPlanInput,
	database: Database = getDb(),
) {
	const data = cookPlanInput.parse(input)

	if (!(await getRecipeForUser(userId, data.recipeId, database)))
		throw new Error('Recipe not found')

	if (data.groceries)
		await takeUpRecipeForUser(userId, data.recipeId, data.groceries, database)

	return putInProgress(database, userId, {
		recipeId: data.recipeId,
		skipped: data.skipped,
		plannedAt: data.plannedAt ?? new Date(),
	})
}

// On the stove: in progress if it wasn't, and what's in the cart is home, since
// it's about to be cooked with. Says how much was put away.
export async function startCookForUser(
	userId: string,
	recipeId: string,
	database: Database = getDb(),
) {
	return database.transaction(async (tx) => {
		// Reads the recipe first, and stops there for one the cook can't.
		await updateCookingForUser(userId, { recipeId, action: 'start' }, tx)
		await tx
			.insert(cookPlans)
			.values({ userId, recipeId, skipped: [] })
			.onConflictDoNothing()

		const { restocked, added } = await clearCheckedGroceriesForUser(userId, tx)

		return { putAway: restocked + added }
	})
}

// Not in progress any more, without cooking it: what was skipped goes with it,
// and what was still to buy for it.
export async function dropPlanForUser(
	userId: string,
	recipeId: string,
	database: Database = getDb(),
	withGroceries = false,
) {
	return database.transaction(async (tx) => {
		await clearTicks(tx, userId, recipeId)

		const [plan] = await tx
			.delete(cookPlans)
			.where(planOf(userId, recipeId))
			.returning({ skipped: cookPlans.skipped, plannedAt: cookPlans.plannedAt })

		// Not in progress, its groceries were listed on their own, and stay.
		if (!plan) return null

		return {
			...plan,
			groceries: withGroceries
				? await letGoOfRecipeForUser(userId, recipeId, tx)
				: undefined,
		}
	})
}

// Cooked: off what's in progress, the fresh food it used up marked out, and
// anything still to buy for it off the list. Hands back how things stood, to take it back.
export async function finishCookForUser(
	userId: string,
	input: FinishCookInput,
	database: Database = getDb(),
) {
	const data = finishCookInput.parse(input)

	// When this cook marked its food out: undo only touches food still as
	// it left it.
	const finishedAt = new Date()

	return database.transaction(async (tx) => {
		await clearTicks(tx, userId, data.recipeId)

		const takeOff = () =>
			tx.delete(cookPlans).where(planOf(userId, data.recipeId)).returning({
				skipped: cookPlans.skipped,
				plannedAt: cookPlans.plannedAt,
			})

		const [plan] = await takeOff()

		// The list before the pantry, as putting away locks them.
		const groceries = await letGoOfRecipeForUser(userId, data.recipeId, tx)

		// A tick that landed while its lines were waited for may have put it back
		// in progress. The plan is still taken off before them too, as dropping
		// one does, so the two never wait on each other.
		const [putBack] = await takeOff()

		const mine = and(
			eq(pantryItems.userId, userId),
			inArray(pantryItems.id, data.usedUp),
		)

		const items = data.usedUp.length
			? await tx
					.select({
						id: pantryItems.id,
						level: pantryItems.level,
						quantity: pantryItems.quantity,
						confirmedAt: pantryItems.confirmedAt,
						boughtAt: pantryItems.boughtAt,
					})
					.from(pantryItems)
					.where(mine)
					// Locked, in one order, so two cooks finishing at once over the
					// same food take turns: each reads what the other left.
					.orderBy(asc(pantryItems.id))
					.for('update')
			: []

		// Out, as "i'm out" says it: a count kept goes to none.
		for (const item of items)
			await tx
				.update(pantryItems)
				.set({
					level: 'out',
					quantity: item.quantity === null ? null : 0,
					confirmedAt: finishedAt,
				})
				.where(and(eq(pantryItems.id, item.id), eq(pantryItems.userId, userId)))

		const mealId = randomUUID()

		await tx.insert(cookedMeals).values({
			id: mealId,
			userId,
			recipeId: data.recipeId,
			cookedAt: finishedAt,
		})

		return {
			plan: plan ?? putBack ?? null,
			items,
			finishedAt,
			groceries,
			mealId,
		}
	})
}

// The last meals cooked, newest first, each with the recipe as the cook can
// still read it.
export async function listCookedForUser(
	userId: string,
	database: Database = getDb(),
) {
	return database
		.select({
			id: cookedMeals.id,
			recipeId: cookedMeals.recipeId,
			cookedAt: cookedMeals.cookedAt,
			title: recipes.title,
			imageUrl: recipes.imageUrl,
			sourceUrl: recipes.sourceUrl,
		})
		.from(cookedMeals)
		.innerJoin(recipes, eq(recipes.id, cookedMeals.recipeId))
		.where(and(eq(cookedMeals.userId, userId), visibleTo(userId, database)))
		.orderBy(desc(cookedMeals.cookedAt))
		.limit(20)
}

// The cook's own dishes, saved, written or cooked, each with how many times
// it was cooked: the most cooked first, then the ones kept last. Drafts wait.
export async function listMyDishesForUser(
	userId: string,
	limit: number,
	database: Database = getDb(),
) {
	const cooked = database
		.select({ recipeId: cookedMeals.recipeId, times: count().as('times') })
		.from(cookedMeals)
		.where(eq(cookedMeals.userId, userId))
		.groupBy(cookedMeals.recipeId)
		.as('cooked')

	const times = sql<number>`coalesce(${cooked.times}, 0)`.mapWith(Number)

	return database
		.select({
			recipeId: recipes.id,
			title: recipes.title,
			imageUrl: recipes.imageUrl,
			sourceUrl: recipes.sourceUrl,
			times,
		})
		.from(recipes)
		.leftJoin(
			shelfRecipes,
			and(
				eq(shelfRecipes.recipeId, recipes.id),
				eq(shelfRecipes.userId, userId),
			),
		)
		.leftJoin(cooked, eq(cooked.recipeId, recipes.id))
		.where(
			and(
				visibleTo(userId, database),
				or(isNotNull(shelfRecipes.id), isNotNull(cooked.recipeId)),
				or(isNull(recipes.userId), isNotNull(recipes.finalizedAt)),
			),
		)
		.orderBy(desc(times), sql`${shelfRecipes.addedAt} desc nulls last`)
		.limit(limit)
}

// Not cooked after all: back in progress as it was, and the food home again as
// it stood.
export async function unfinishCookForUser(
	userId: string,
	input: UnfinishCookInput,
	database: Database = getDb(),
) {
	const data = unfinishCookInput.parse(input)
	const plan = data.plan

	if (plan && !(await getRecipeForUser(userId, data.recipeId, database)))
		throw new Error('Recipe not found')

	await database.transaction(async (tx) => {
		if (data.groceries)
			await takeUpRecipeForUser(userId, data.recipeId, data.groceries, tx)

		await tx.delete(cookedMeals).where(
			and(
				eq(cookedMeals.userId, userId),
				eq(cookedMeals.recipeId, data.recipeId),
				// An app from before finishing named its meal knows only when.
				data.mealId
					? eq(cookedMeals.id, data.mealId)
					: eq(cookedMeals.cookedAt, data.finishedAt),
			),
		)

		// Saved again since, the newer plan stands.
		if (plan)
			await tx
				.insert(cookPlans)
				.values({
					userId,
					recipeId: data.recipeId,
					skipped: plan.skipped,
					plannedAt: plan.plannedAt ?? new Date(),
				})
				.onConflictDoNothing()

		// Only what finishing changed, and only on food no one has touched
		// since: restocked, or used up by a later cook, keeps the newer word.
		for (const item of data.items)
			await tx
				.update(pantryItems)
				.set({
					level: item.level,
					quantity: item.quantity,
					confirmedAt: item.confirmedAt,
				})
				.where(
					and(
						eq(pantryItems.id, item.id),
						eq(pantryItems.userId, userId),
						eq(pantryItems.confirmedAt, data.finishedAt),
					),
				)
	})
}
