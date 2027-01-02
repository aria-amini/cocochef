import {
	type GroceryInput,
	groceryFields,
	groceryInputs,
} from '@cocochef/shared/groceries/input'
import { sameItem } from '@cocochef/shared/groceries/model'
import {
	findForRecipe,
	findInPantry,
	keptOnHand,
} from '@cocochef/shared/pantry/foods'
import { pantryBrand } from '@cocochef/shared/pantry/input'
import { foodsOf, listedIn } from '@cocochef/shared/pantry/readiness'
import { lineStatus } from '@cocochef/shared/pantry/status'
import { ingredientCategory } from '@cocochef/shared/recipes/ingredient-groups'
import {
	and,
	asc,
	count,
	eq,
	getTableColumns,
	inArray,
	isNotNull,
	isNull,
	ne,
	notExists,
} from 'drizzle-orm'

import { type Database, getDb, type Queryable } from '@/db/connection'
import {
	cookPlans,
	groceryItemRecipes,
	groceryItems,
	pantryItems,
	recipes,
	type StockedWas,
} from '@/db/schema'
import {
	listPantryForUser,
	restockPantryForUser,
} from '@/lib/pantry/repository'
import { ingredientLinesFor, visibleTo } from '@/lib/recipes/repository'

// A line's columns, without the retired recipe ones it still carries.
const {
	recipeId: _recipeId,
	recipeTitle: _recipeTitle,
	...listed
} = getTableColumns(groceryItems)

// The list, each line with the recipes that are asking for it, and whether
// each made the line or was added to one already there.
export async function listGroceriesForUser(
	userId: string,
	database: Database = getDb(),
) {
	const items = await database
		.select(listed)
		.from(groceryItems)
		.where(eq(groceryItems.userId, userId))
		.orderBy(asc(groceryItems.createdAt))

	if (!items.length) return items.map((item) => ({ ...item, recipes: [] }))

	const marks = await database
		.select({
			itemId: groceryItemRecipes.itemId,
			id: recipes.id,
			title: recipes.title,
			made: groceryItemRecipes.made,
		})
		.from(groceryItemRecipes)
		.innerJoin(recipes, eq(recipes.id, groceryItemRecipes.recipeId))
		.where(
			inArray(
				groceryItemRecipes.itemId,
				items.map((item) => item.id),
			),
		)

	return items.map((item) => ({
		...item,
		recipes: marks
			.filter((mark) => mark.itemId === item.id)
			.map(({ id, title, made }) => ({ id, title, made })),
	}))
}

// How many items are still to buy.
export async function countWaitingGroceriesForUser(
	userId: string,
	database: Database = getDb(),
) {
	const [row] = await database
		.select({ waiting: count() })
		.from(groceryItems)
		.where(and(eq(groceryItems.userId, userId), isNull(groceryItems.checkedAt)))

	return row?.waiting ?? 0
}

// Adds what is not already waiting on the list, each shelved in its aisle.
// A food already waiting is not added twice, but the recipe that asked for it
// again is kept with it. A line already in the cart goes back on: it is
// needed again. A line given no brand takes the one the pantry keeps for
// its food, so the brand bought last time is the one to look for.
export async function addGroceriesForUser(
	userId: string,
	inputs: GroceryInput[],
	database: Database = getDb(),
) {
	const rows = groceryInputs.parse(inputs)

	return database.transaction(async (tx) => {
		const waiting = await tx
			.select({ id: groceryItems.id, text: groceryItems.text })
			.from(groceryItems)
			.where(
				and(eq(groceryItems.userId, userId), isNull(groceryItems.checkedAt)),
			)

		const seen = new Map(waiting.map((item) => [sameItem(item.text), item.id]))
		const fresh: (GroceryInput & { id: string })[] = []
		const marks: Mark[] = []

		for (const row of rows) {
			const key = sameItem(row.text)
			const kept = seen.get(key)

			if (kept) {
				for (const recipeId of row.recipeIds ?? [])
					marks.push({ itemId: kept, recipeId, made: false })

				continue
			}

			const id = row.id ?? crypto.randomUUID()

			seen.set(key, id)
			fresh.push({ ...row, id })

			for (const recipeId of row.recipeIds ?? [])
				marks.push({ itemId: id, recipeId, made: true })
		}

		const now = Date.now()

		const pantry = fresh.some((row) => row.brand === undefined)
			? await listPantryForUser(userId, tx)
			: []

		const added = fresh.length
			? await tx
					.insert(groceryItems)
					.values(
						fresh.map((row, index) => ({
							id: row.id,
							userId,
							text: row.text,
							category: ingredientCategory(row.text),
							brand:
								row.brand === undefined
									? (findInPantry(row.text, pantry)?.brand ?? null)
									: row.brand,
							// One millisecond apart, so the list keeps the order they came in.
							createdAt: new Date(now + index),
						})),
					)
					// A phone that never heard the first answer sends it again.
					.onConflictDoNothing()
					.returning()
			: []

		const mine = new Set([...waiting, ...added].map((item) => item.id))

		// An id that was taken already may be another cook's line.
		await markRecipes(
			tx,
			userId,
			marks.filter((mark) => mine.has(mark.itemId)),
		)

		return added
	})
}

// Into the cart is into the kitchen. A tick tops up the pantry item for the
// line's food, back to enough and dated today, or makes one named for its
// food; the line keeps what that item was. An untick puts it back as it
// stood, or takes away the one the tick made.
export async function setGroceryCheckedForUser(
	userId: string,
	id: string,
	checked: boolean,
	database: Database = getDb(),
) {
	return database.transaction(async (tx) => {
		// Locked, so two ticks at once cannot both stock the food.
		const [line] = await tx
			.select()
			.from(groceryItems)
			.where(and(eq(groceryItems.id, id), eq(groceryItems.userId, userId)))
			.for('update')

		if (!line) return null

		// Ticked twice, or unticked twice, changes nothing more.
		if (!!line.checkedAt === checked) return { item: line }

		if (!checked) {
			if (line.stockedId) {
				// Two lines can fill one pantry item, such as "garlic" and "2 cloves
				// garlic". The first ticked holds what the item was before; while
				// another stays ticked the item stays filled, and the first hands
				// its memory on, so the last untick puts back the item as it was.
				const [next] = await tx
					.select({ id: groceryItems.id, checkedAt: groceryItems.checkedAt })
					.from(groceryItems)
					.where(
						and(
							eq(groceryItems.userId, userId),
							eq(groceryItems.stockedId, line.stockedId),
							ne(groceryItems.id, id),
							isNotNull(groceryItems.checkedAt),
						),
					)
					.orderBy(asc(groceryItems.checkedAt))
					.limit(1)

				if (!next) await putBack(userId, line.stockedId, line.stockedWas, tx)
				else if (
					line.checkedAt &&
					next.checkedAt &&
					line.checkedAt <= next.checkedAt
				)
					await tx
						.update(groceryItems)
						.set({ stockedWas: line.stockedWas })
						.where(eq(groceryItems.id, next.id))
			}

			const [item] = await tx
				.update(groceryItems)
				.set({ checkedAt: null, stockedId: null, stockedWas: null })
				.where(eq(groceryItems.id, id))
				.returning()

			return { item: item ?? line }
		}

		// A tick only means it is in the cart; the kitchen hears about it when
		// the cart is cleared and the cook says what to put away.
		const [item] = await tx
			.update(groceryItems)
			.set({ checkedAt: new Date() })
			.where(eq(groceryItems.id, id))
			.returning()

		// While the line is still held: a cart cleared next takes it, and what it
		// was for, with it.
		await planWhatFor(userId, id, tx)

		return { item: item ?? line }
	})
}

// Food bought for a recipe is a meal on its way: the recipe goes in progress,
// or back in it when it was cooked or dropped before its food was bought. Only
// once all of it is home or listed, though: one food added on its own doesn't
// start a recipe. What a kitchen keeps on hand, as salt, is taken as home.
async function planWhatFor(userId: string, id: string, database: Queryable) {
	const wanted = await database
		.select({ recipeId: groceryItemRecipes.recipeId })
		.from(groceryItemRecipes)
		.innerJoin(recipes, eq(recipes.id, groceryItemRecipes.recipeId))
		.where(
			and(
				eq(groceryItemRecipes.itemId, id),
				visibleTo(userId, database),
				notExists(
					database
						.select({ recipeId: cookPlans.recipeId })
						.from(cookPlans)
						.where(
							and(
								eq(cookPlans.userId, userId),
								eq(cookPlans.recipeId, groceryItemRecipes.recipeId),
							),
						),
				),
			),
		)

	if (!wanted.length) return

	const ids = wanted.map((each) => each.recipeId)

	const [lines, pantry, listed] = await Promise.all([
		ingredientLinesFor(ids, database),
		listPantryForUser(userId, database),
		database
			.select({
				recipeId: groceryItemRecipes.recipeId,
				text: groceryItems.text,
			})
			.from(groceryItems)
			.innerJoin(
				groceryItemRecipes,
				eq(groceryItemRecipes.itemId, groceryItems.id),
			)
			.where(
				and(
					eq(groceryItems.userId, userId),
					inArray(groceryItemRecipes.recipeId, ids),
				),
			),
	])

	const kept = pantry.filter((item) => item.level !== 'out')

	const plans = ids.flatMap((recipeId) => {
		const isListed = listedIn(
			listed.filter((line) => line.recipeId === recipeId),
		)

		const unlisted = foodsOf(lines.get(recipeId) ?? []).filter(
			(line) =>
				// Water and the like are never bought.
				lineStatus(line, [], []) &&
				!isListed(line) &&
				!findForRecipe(line, kept),
		)

		return unlisted.every((line) => keptOnHand(line, ingredientCategory(line)))
			? [{ userId, recipeId, skipped: unlisted }]
			: []
	})

	if (!plans.length) return

	await database.insert(cookPlans).values(plans).onConflictDoNothing()
}

// A pantry item back as it stood before a tick filled it, or gone if the
// tick made it. Ticks no longer fill the pantry, but lines ticked before
// that changed still remember what they filled.
async function putBack(
	userId: string,
	pantryId: string,
	was: StockedWas | null,
	database: Queryable,
) {
	const mine = and(eq(pantryItems.id, pantryId), eq(pantryItems.userId, userId))

	if (!was) {
		await database.delete(pantryItems).where(mine)

		return
	}

	const back: Partial<typeof pantryItems.$inferInsert> = {
		level: was.level,
		quantity: was.quantity,
		confirmedAt: new Date(was.confirmedAt),
		boughtAt: new Date(was.boughtAt),
	}

	// Remembered before brands were kept, it leaves the brand alone.
	if (was.brand !== undefined) back.brand = was.brand

	await database.update(pantryItems).set(back).where(mine)
}

// The brand to buy, or none when left blank.
export async function setGroceryBrandForUser(
	userId: string,
	id: string,
	brand: string | null,
	database: Database = getDb(),
) {
	const [item] = await database
		.update(groceryItems)
		.set({ brand: pantryBrand.nullable().parse(brand) })
		.where(and(eq(groceryItems.id, id), eq(groceryItems.userId, userId)))
		.returning()

	return item ?? null
}

// A renamed line may belong in another aisle.
export async function renameGroceryForUser(
	userId: string,
	id: string,
	text: string,
	database: Database = getDb(),
) {
	const name = groceryFields.text.parse(text)

	const [item] = await database
		.update(groceryItems)
		.set({ text: name, category: ingredientCategory(name) })
		.where(and(eq(groceryItems.id, id), eq(groceryItems.userId, userId)))
		.returning()

	return item ?? null
}

// A line still to buy takes on more recipes, and enough for them all: both land,
// or neither does.
export async function joinGroceryForUser(
	userId: string,
	id: string,
	recipeIds: readonly string[],
	text: string,
	database: Database = getDb(),
) {
	return database.transaction(async (tx) => {
		const name = groceryFields.text.parse(text)

		const [item] = await tx
			.update(groceryItems)
			.set({ text: name, category: ingredientCategory(name) })
			.where(
				and(
					eq(groceryItems.id, id),
					eq(groceryItems.userId, userId),
					isNull(groceryItems.checkedAt),
				),
			)
			.returning()

		if (!item) throw new Error("that isn't on your list any more")

		await markRecipes(
			tx,
			userId,
			recipeIds.map((recipeId) => ({ itemId: id, recipeId, made: false })),
		)

		return item
	})
}

// One recipe gives up its share of a line two recipes have: the line keeps
// the rest of the amount, and no longer says it's for that recipe.
export async function leaveGroceryForUser(
	userId: string,
	id: string,
	recipeId: string,
	text: string,
	database: Database = getDb(),
) {
	return database.transaction(async (tx) => {
		const name = groceryFields.text.parse(text)

		const [item] = await tx
			.update(groceryItems)
			.set({ text: name, category: ingredientCategory(name) })
			.where(and(eq(groceryItems.id, id), eq(groceryItems.userId, userId)))
			.returning()

		if (!item) return null

		await tx
			.delete(groceryItemRecipes)
			.where(
				and(
					eq(groceryItemRecipes.itemId, id),
					eq(groceryItemRecipes.recipeId, recipeId),
				),
			)

		return item
	})
}

export async function deleteGroceryForUser(
	userId: string,
	id: string,
	database: Database = getDb(),
) {
	await database
		.delete(groceryItems)
		.where(and(eq(groceryItems.id, id), eq(groceryItems.userId, userId)))
}

// What a put-away did, kept for a moment so it can be taken back: the lines
// that left the list, the pantry items it topped up and how they stood, and
// the ones it made. Dates are ISO strings, since it travels to the cook and
// back.
export type PutAway = {
	lines: {
		id: string
		text: string
		brand?: string | null | undefined
		recipes: string[]
		// Which of those made the line. A put-away from an older app doesn't say.
		madeFor?: string[] | undefined
		// None on a line still to buy, cleared with the whole list.
		checkedAt: string | null
		createdAt: string
	}[]
	topped: { id: string; was: StockedWas }[]
	made: string[]
}

// The cart put away: every ticked line goes into the pantry, topping up what
// is there or adding what is not, and leaves the list. A line that already
// filled the pantry when it was ticked is not counted twice. Given `ids`, only
// those go: a clear sent late leaves what was ticked since.
export async function clearCheckedGroceriesForUser(
	userId: string,
	database: Queryable = getDb(),
	ids?: string[],
) {
	return database.transaction(async (tx) => {
		const ticked = await tx
			.select()
			.from(groceryItems)
			.where(
				and(
					eq(groceryItems.userId, userId),
					isNotNull(groceryItems.checkedAt),
					ids && inArray(groceryItems.id, ids),
				),
			)
			// Locked, so two clears at once cannot both put the same line away.
			.for('update')

		const marks = ticked.length
			? await tx
					.select()
					.from(groceryItemRecipes)
					.where(
						inArray(
							groceryItemRecipes.itemId,
							ticked.map((line) => line.id),
						),
					)
			: []

		const bought = ticked.filter((line) => !line.stockedId)

		const before = bought.length ? await listPantryForUser(userId, tx) : []

		const stocked = bought.length
			? await restockPantryForUser(
					userId,
					bought.map(({ text, category, brand }) => ({
						text,
						category,
						brand,
					})),
					tx,
				)
			: { restocked: 0, added: 0, restockedIds: [], addedIds: [] }

		// Only the lines read above: one ticked meanwhile was never offered.
		if (ticked.length)
			await tx.delete(groceryItems).where(
				and(
					eq(groceryItems.userId, userId),
					inArray(
						groceryItems.id,
						ticked.map((line) => line.id),
					),
				),
			)

		const undo: PutAway = {
			lines: asTheyWere(ticked, marks),
			topped: stocked.restockedIds.flatMap((id) => {
				const was = before.find((item) => item.id === id)

				return was
					? [
							{
								id,
								was: {
									level: was.level,
									quantity: was.quantity,
									confirmedAt: was.confirmedAt.toISOString(),
									boughtAt: was.boughtAt.toISOString(),
									brand: was.brand,
								},
							},
						]
					: []
			}),
			made: stocked.addedIds,
		}

		return {
			cleared: ticked.length,
			restocked: stocked.restocked,
			added: stocked.added,
			undo,
		}
	})
}

// Lines about to go, with the recipes they're for, to put back.
const asTheyWere = (
	lines: (typeof groceryItems.$inferSelect)[],
	marks: (typeof groceryItemRecipes.$inferSelect)[],
): PutAway['lines'] =>
	lines.map((line) => {
		const mine = marks.filter((mark) => mark.itemId === line.id)

		return {
			id: line.id,
			text: line.text,
			brand: line.brand,
			recipes: mine.map((mark) => mark.recipeId),
			madeFor: mine.flatMap((mark) => (mark.made ? [mark.recipeId] : [])),
			checkedAt: line.checkedAt?.toISOString() ?? null,
			createdAt: line.createdAt.toISOString(),
		}
	})

// The whole list thrown away, ticked or not. Nothing goes in the pantry: the
// cook is starting over, not home from the shop. Given `only`, just those go.
export async function clearGroceriesForUser(
	userId: string,
	database: Queryable = getDb(),
	only?: string[],
) {
	return database.transaction(async (tx) => {
		const lines = await tx
			.select()
			.from(groceryItems)
			.where(
				and(
					eq(groceryItems.userId, userId),
					only && inArray(groceryItems.id, only),
				),
			)
			.for('update')

		const ids = lines.map((line) => line.id)

		const marks = ids.length
			? await tx
					.select()
					.from(groceryItemRecipes)
					.where(inArray(groceryItemRecipes.itemId, ids))
			: []

		// Only the lines read above, so undo has every one that went.
		if (ids.length)
			await tx
				.delete(groceryItems)
				.where(
					and(eq(groceryItems.userId, userId), inArray(groceryItems.id, ids)),
				)

		const undo: PutAway = {
			lines: asTheyWere(lines, marks),
			topped: [],
			made: [],
		}

		return { undo }
	})
}

// A put-away taken back: the pantry items it topped up stand as they did and
// the ones it made go, and the lines return to the cart as they were.
export async function restoreCartForUser(
	userId: string,
	undo: PutAway,
	database: Database = getDb(),
) {
	return database.transaction(async (tx) => {
		const ids = undo.lines.map((line) => line.id)

		// Taken back already, and sent again by a phone that never heard so: the
		// list and the pantry may have changed since.
		const there = await tx.$count(groceryItems, inArray(groceryItems.id, ids))

		if (there) return []

		const back = undo.lines.length
			? await tx
					.insert(groceryItems)
					.values(
						undo.lines.map((line) => ({
							id: line.id,
							userId,
							text: line.text,
							category: ingredientCategory(line.text),
							brand: line.brand ?? null,
							checkedAt: line.checkedAt ? new Date(line.checkedAt) : null,
							createdAt: new Date(line.createdAt),
						})),
					)
					.onConflictDoNothing()
					.returning()
			: []

		// Sent twice at once, the other took them back.
		if (!back.length) return []

		for (const { id, was } of undo.topped) await putBack(userId, id, was, tx)

		if (undo.made.length)
			await tx
				.delete(pantryItems)
				.where(
					and(
						eq(pantryItems.userId, userId),
						inArray(pantryItems.id, undo.made),
					),
				)

		// Only the recipes still there, and only for the lines that came back.
		const came = new Set(back.map((line) => line.id))

		const wanted = undo.lines
			.filter((line) => came.has(line.id))
			.flatMap((line) =>
				line.recipes.map((recipeId) => ({
					itemId: line.id,
					recipeId,
					made: line.madeFor?.includes(recipeId) ?? false,
				})),
			)

		await markRecipes(tx, userId, wanted)

		return back
	})
}

// A line's mark for a recipe, and whether the recipe made the line.
type Mark = { itemId: string; recipeId: string; made?: boolean }

// Marks lines with the recipes they're for, only those still there that the
// cook can see: one deleted since, or another's private recipe, is left off.
async function markRecipes(
	tx: Parameters<Parameters<Database['transaction']>[0]>[0],
	userId: string,
	marks: Mark[],
) {
	if (!marks.length) return

	const seen = await tx
		.select({ id: recipes.id })
		.from(recipes)
		.where(
			and(
				inArray(recipes.id, [...new Set(marks.map((mark) => mark.recipeId))]),
				visibleTo(userId, tx),
			),
		)

	const kept = new Set(seen.map((recipe) => recipe.id))
	const allowed = marks.filter((mark) => kept.has(mark.recipeId))

	if (allowed.length)
		await tx.insert(groceryItemRecipes).values(allowed).onConflictDoNothing()
}

// A recipe's lines still waiting on the list: those it made and no other
// recipe asks for, which can go with it, and the rest, which only lose its
// mark. A line typed by hand that the recipe added to is the cook's, and
// stays. What's in the cart stays too, since it may be bought.
export async function recipeLinesForUser(
	userId: string,
	recipeId: string,
	database: Queryable = getDb(),
) {
	const waiting = await database
		.select({ id: groceryItems.id, made: groceryItemRecipes.made })
		.from(groceryItems)
		.innerJoin(
			groceryItemRecipes,
			eq(groceryItemRecipes.itemId, groceryItems.id),
		)
		.where(
			and(
				eq(groceryItems.userId, userId),
				eq(groceryItemRecipes.recipeId, recipeId),
				isNull(groceryItems.checkedAt),
			),
		)

	const ids = waiting.map((line) => line.id)

	const shared = new Set(
		ids.length
			? (
					await database
						.select({ id: groceryItemRecipes.itemId })
						.from(groceryItemRecipes)
						.where(
							and(
								inArray(groceryItemRecipes.itemId, ids),
								ne(groceryItemRecipes.recipeId, recipeId),
							),
						)
				).map((link) => link.id)
			: [],
	)

	const going = waiting.filter((line) => line.made && !shared.has(line.id))

	return {
		going: going.map((line) => line.id),
		staying: ids.filter((id) => !going.some((line) => line.id === id)),
	}
}

// A recipe let go of, once it's gone: the lines it made go, and the rest
// lose its mark.
export async function leaveRecipeForUser(
	userId: string,
	recipeId: string,
	lines: { going: string[]; staying: string[] },
	database: Queryable = getDb(),
) {
	await database.transaction(async (tx) => {
		// Checked again as it goes: a line put in the cart, or taken up by
		// another recipe, since it was found stays.
		if (lines.going.length)
			await tx.delete(groceryItems).where(
				and(
					eq(groceryItems.userId, userId),
					inArray(groceryItems.id, lines.going),
					isNull(groceryItems.checkedAt),
					notExists(
						tx
							.select({ id: groceryItemRecipes.itemId })
							.from(groceryItemRecipes)
							.where(
								and(
									eq(groceryItemRecipes.itemId, groceryItems.id),
									ne(groceryItemRecipes.recipeId, recipeId),
								),
							),
					),
				),
			)

		// Whatever stayed loses this recipe's mark.
		const kept = [...lines.going, ...lines.staying]

		if (kept.length)
			await tx
				.delete(groceryItemRecipes)
				.where(
					and(
						inArray(groceryItemRecipes.itemId, kept),
						eq(groceryItemRecipes.recipeId, recipeId),
					),
				)
	})
}

// What a recipe cooked or removed left the list with, to put it back: the lines
// that went, and the ones that stayed without its mark.
export type LetGo = {
	lines: {
		id: string
		text: string
		brand: string | null
		createdAt: string
		// Set on one used up straight from the cart.
		checkedAt?: string | null | undefined
		// Whether the recipe put it on the list. An older app doesn't say.
		made?: boolean | undefined
	}[]
	marks: { id: string; made: boolean }[]
}

// A meal over, or not happening: what was still to buy for it goes, and what
// stays, in the cart or for another recipe, is no longer for it. So nothing on
// the list brings the recipe back. What the cook used up straight from the cart
// goes too, unless another recipe wants it.
export async function letGoOfRecipeForUser(
	userId: string,
	recipeId: string,
	database: Queryable = getDb(),
	usedUp: string[] = [],
): Promise<LetGo> {
	return database.transaction(async (tx) => {
		const marked = await tx
			.select({
				id: groceryItems.id,
				text: groceryItems.text,
				brand: groceryItems.brand,
				createdAt: groceryItems.createdAt,
				checkedAt: groceryItems.checkedAt,
				made: groceryItemRecipes.made,
			})
			.from(groceryItems)
			.innerJoin(
				groceryItemRecipes,
				eq(groceryItemRecipes.itemId, groceryItems.id),
			)
			.where(
				and(
					eq(groceryItems.userId, userId),
					eq(groceryItemRecipes.recipeId, recipeId),
				),
			)
			.orderBy(asc(groceryItems.id))
			.for('update', { of: groceryItems })

		if (!marked.length) return { lines: [], marks: [] }

		const { going } = await recipeLinesForUser(userId, recipeId, tx)

		const eaten = usedUp.length
			? await tx
					.delete(groceryItems)
					.where(
						and(
							eq(groceryItems.userId, userId),
							inArray(
								groceryItems.id,
								marked.flatMap((line) =>
									line.checkedAt && usedUp.includes(line.id) ? [line.id] : [],
								),
							),
							notExists(
								tx
									.select({ id: groceryItemRecipes.itemId })
									.from(groceryItemRecipes)
									.where(
										and(
											eq(groceryItemRecipes.itemId, groceryItems.id),
											ne(groceryItemRecipes.recipeId, recipeId),
										),
									),
							),
						),
					)
					.returning({ id: groceryItems.id })
			: []

		const off = new Set([...going, ...eaten.map((line) => line.id)])
		const gone = marked.filter((line) => off.has(line.id))
		const kept = marked.filter((line) => !off.has(line.id))

		await leaveRecipeForUser(
			userId,
			recipeId,
			{ going, staying: kept.map((line) => line.id) },
			tx,
		)

		return {
			lines: gone.map(({ id, text, brand, createdAt, checkedAt, made }) => ({
				id,
				text,
				brand,
				createdAt: createdAt.toISOString(),
				checkedAt: checkedAt?.toISOString(),
				made,
			})),
			marks: kept.map(({ id, made }) => ({ id, made })),
		}
	})
}

// That taken back: the lines on the list again, all of them for the recipe.
export async function takeUpRecipeForUser(
	userId: string,
	recipeId: string,
	was: LetGo,
	database: Queryable = getDb(),
) {
	await database.transaction(async (tx) => {
		const back = was.lines.length
			? await tx
					.insert(groceryItems)
					.values(
						was.lines.map((line) => ({
							id: line.id,
							userId,
							text: line.text,
							category: ingredientCategory(line.text),
							brand: line.brand,
							createdAt: new Date(line.createdAt),
							checkedAt: line.checkedAt ? new Date(line.checkedAt) : null,
						})),
					)
					.onConflictDoNothing()
					.returning({ id: groceryItems.id })
			: []

		// Only lines still there, and the cook's own.
		const there = was.marks.length
			? await tx
					.select({ id: groceryItems.id })
					.from(groceryItems)
					.where(
						and(
							eq(groceryItems.userId, userId),
							inArray(
								groceryItems.id,
								was.marks.map((mark) => mark.id),
							),
						),
					)
			: []

		await markRecipes(tx, userId, [
			...back.map(({ id }) => ({
				itemId: id,
				recipeId,
				made: was.lines.find((line) => line.id === id)?.made ?? true,
			})),
			...was.marks
				.filter((mark) => there.some(({ id }) => id === mark.id))
				.map(({ id, made }) => ({ itemId: id, recipeId, made })),
		])
	})
}
