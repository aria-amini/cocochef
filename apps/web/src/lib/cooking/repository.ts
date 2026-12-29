import { ingredientHeading } from '@cocochef/shared/recipes/ingredient-line'
import { checkableStepIndexes } from '@cocochef/shared/recipes/step-groups'
import { and, eq } from 'drizzle-orm'

import { type Database, getDb, type Queryable } from '@/db/connection'
import { cookingProgress, recipes } from '@/db/schema'
import { getRecipeForUser } from '@/lib/recipes/repository'

import { cookingCommand, type CookingCommand } from './schema'

// Ticks left this long were for a meal long eaten: the next one starts clean.
const ticksLast = 24 * 60 * 60 * 1000

// Left this long, the meal is over, or never happened: it isn't on the stove.
const cookingLasts = 6 * 60 * 60 * 1000

// Whether what was ticked is for this cook of this recipe, as it is written.
const isThisMeal = (
	stored: { content: string; updatedAt: Date },
	content: string,
) =>
	stored.content === content &&
	Date.now() - stored.updatedAt.getTime() < ticksLast

export async function getCookingForUser(
	userId: string,
	recipeId: string,
	database: Database = getDb(),
) {
	const recipe = await getRecipeForUser(userId, recipeId, database)

	if (!recipe) return null

	const [progress] = await database
		.select()
		.from(cookingProgress)
		.where(
			and(
				eq(cookingProgress.userId, userId),
				eq(cookingProgress.recipeId, recipeId),
			),
		)

	return progress &&
		isThisMeal(progress, JSON.stringify([recipe.ingredients, recipe.steps]))
		? {
				...progress,
				active:
					progress.active &&
					Date.now() - progress.updatedAt.getTime() < cookingLasts,
			}
		: null
}

export async function updateCookingForUser(
	userId: string,
	input: CookingCommand,
	database: Queryable = getDb(),
) {
	const data = cookingCommand.parse(input)
	const recipe = await getRecipeForUser(userId, data.recipeId, database)

	if (!recipe) throw new Error('Recipe not found')
	const content = JSON.stringify([recipe.ingredients, recipe.steps])

	const where = and(
		eq(cookingProgress.userId, userId),
		eq(cookingProgress.recipeId, data.recipeId),
	)

	return database.transaction(async (tx) => {
		// Upsert first serializes commands for this user and recipe, including a
		// simultaneous first start from two devices.
		await tx
			.insert(cookingProgress)
			.values({
				userId,
				recipeId: data.recipeId,
				active: false,
				checked: [],
				content,
				updatedAt: new Date(),
			})
			.onConflictDoNothing()

		const [stored] = await tx
			.select()
			.from(cookingProgress)
			.where(where)
			.for('update')

		if (!stored) {
			if (data.action === 'finish') return null
			throw new Error('Cooking session not found')
		}

		if (data.action === 'finish') {
			await tx.delete(cookingProgress).where(where)

			return null
		}

		const going = isThisMeal(stored, content)
		const checked = new Set(going ? stored.checked : [])

		if (data.action === 'check') {
			if (!stored.active || !going)
				throw new Error('Start cooking before checking items')
			const item = data.item!
			const index = Number(item.slice(1))

			const line =
				item[0] === 'i' ? recipe.ingredients[index] : recipe.steps[index]

			// A heading or a group's label is not something to tick off.
			const tickable =
				item[0] === 'i'
					? line !== undefined && ingredientHeading(line) === undefined
					: checkableStepIndexes(recipe.steps).includes(index)

			if (!line || !tickable) throw new Error('Cooking item not found')

			if (data.done) checked.add(item)
			else checked.delete(item)
		}

		const [progress] = await tx
			.update(cookingProgress)
			.set({
				active: data.action === 'pause' ? false : true,
				checked: [...checked],
				content,
				startedAt: going ? stored.startedAt : new Date(),
				updatedAt: new Date(),
			})
			.where(where)
			.returning()

		return progress ?? null
	})
}

// Every recipe on the stove, wherever it's asked.
export async function listActiveCookingForUser(
	userId: string,
	database: Database = getDb(),
) {
	const sessions = await database
		.select({ recipeId: cookingProgress.recipeId, title: recipes.title })
		.from(cookingProgress)
		.innerJoin(recipes, eq(recipes.id, cookingProgress.recipeId))
		.where(
			and(eq(cookingProgress.userId, userId), eq(cookingProgress.active, true)),
		)

	return (
		await Promise.all(
			sessions.map(async (session) => {
				const progress = await getCookingForUser(
					userId,
					session.recipeId,
					database,
				)

				return progress?.active
					? {
							...progress,
							title: session.title,
							steps: checkableStepIndexes(
								(await getRecipeForUser(userId, session.recipeId, database))
									?.steps ?? [],
							).length,
						}
					: null
			}),
		)
	).filter((session) => session !== null)
}
