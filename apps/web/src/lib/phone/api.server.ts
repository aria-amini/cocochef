import * as Sentry from '@sentry/tanstackstart-react'
import { DrizzleQueryError } from 'drizzle-orm'
import { toJSONAsync } from 'seroval'
import { z } from 'zod'

import * as assistant from '@/lib/assistant/server'
import { getCurrentSession } from '@/lib/auth/session'
import * as cooking from '@/lib/cooking/server'
import * as discover from '@/lib/discover/server'
import * as groceries from '@/lib/groceries/server'
import * as home from '@/lib/home/server'
import * as imports from '@/lib/import/server'
import { productPhoto } from '@/lib/pantry/photo'
import * as pantry from '@/lib/pantry/server'
import * as recipes from '@/lib/recipes/server'
import {
	getAvatarUploadUrl,
	getAvatarUrl,
	getRecipePhotoUploadUrl,
} from '@/lib/s3'
import * as sharing from '@/lib/sharing/server'

// Some of these modules also export helpers for other server code, which take
// a user's id on trust. Each function the phone may call is named here, so a
// helper is never reachable.
const callable = {
	assistant: {
		regroupIngredients: assistant.regroupIngredients,
		suggestAmounts: assistant.suggestAmounts,
		suggestIngredientSections: assistant.suggestIngredientSections,
		suggestSectionLines: assistant.suggestSectionLines,
		suggestSectionName: assistant.suggestSectionName,
	},
	cooking: {
		dropPlan: cooking.dropPlan,
		finishCook: cooking.finishCook,
		getCooking: cooking.getCooking,
		getPlan: cooking.getPlan,
		listCooked: cooking.listCooked,
		listInProgress: cooking.listInProgress,
		planCook: cooking.planCook,
		startCook: cooking.startCook,
		unfinishCook: cooking.unfinishCook,
		updateCooking: cooking.updateCooking,
	},
	discover: {
		dinnerRows: discover.dinnerRows,
		dinnersUsing: discover.dinnersUsing,
		moreDinners: discover.moreDinners,
		popularRecipes: discover.popularRecipes,
		searchRecipes: discover.searchRecipes,
	},
	groceries: {
		addGroceries: groceries.addGroceries,
		clearCheckedGroceries: groceries.clearCheckedGroceries,
		clearGroceries: groceries.clearGroceries,
		countWaitingGroceries: groceries.countWaitingGroceries,
		deleteGrocery: groceries.deleteGrocery,
		getMyGroceryShare: groceries.getMyGroceryShare,
		joinGrocery: groceries.joinGrocery,
		leaveGrocery: groceries.leaveGrocery,
		listGroceries: groceries.listGroceries,
		recipeLinesGoing: groceries.recipeLinesGoing,
		renameGrocery: groceries.renameGrocery,
		restoreCart: groceries.restoreCart,
		setGroceryBrand: groceries.setGroceryBrand,
		setGroceryChecked: groceries.setGroceryChecked,
		shareGroceries: groceries.shareGroceries,
		stopSharingGroceries: groceries.stopSharingGroceries,
	},
	home: {
		homeNow: home.homeNow,
	},
	import: {
		importRecipe: imports.importRecipe,
		peekRecipes: imports.peekRecipes,
	},
	pantry: {
		createPantryItems: pantry.createPantryItems,
		deletePantryItem: pantry.deletePantryItem,
		haveFood: pantry.haveFood,
		keepPantryItem: pantry.keepPantryItem,
		listBrands: pantry.listBrands,
		listPantry: pantry.listPantry,
		pantryOnHand: pantry.pantryOnHand,
		restockPantryItem: pantry.restockPantryItem,
		restorePantryItem: pantry.restorePantryItem,
		setPantryItemBrand: pantry.setPantryItemBrand,
		setPantryItemCount: pantry.setPantryItemCount,
		setPantryItemFrozen: pantry.setPantryItemFrozen,
		setPantryItemLevel: pantry.setPantryItemLevel,
	},
	photos: {
		getAvatarUploadUrl,
		getAvatarUrl,
		getRecipePhotoUploadUrl,
		productPhoto,
	},
	recipes: {
		createRecipe: recipes.createRecipe,
		deleteRecipe: recipes.deleteRecipe,
		deleteRecipes: recipes.deleteRecipes,
		exportRecipes: recipes.exportRecipes,
		getRecipe: recipes.getRecipe,
		importRecipes: recipes.importRecipes,
		listShelf: recipes.listShelf,
		listShelfReadiness: recipes.listShelfReadiness,
		removeSavedRecipe: recipes.removeSavedRecipe,
		saveRecipe: recipes.saveRecipe,
		updateRecipe: recipes.updateRecipe,
	},
	session: { getCurrentSession },
	sharing: {
		createWebSharingLink: sharing.createWebSharingLink,
		getMyRecipeShare: sharing.getMyRecipeShare,
		getMySharingProfile: sharing.getMySharingProfile,
		openSharingProfile: sharing.openSharingProfile,
		publishRecipes: sharing.publishRecipes,
		updateRecipeShare: sharing.updateRecipeShare,
		updateSharingProfile: sharing.updateSharingProfile,
	},
}

// Each function checks its own input, so any may be handed to it.
type Callable = {
	run(options: {
		data: unknown
	}): Promise<object | string | number | boolean | null | undefined | void>
}

// By the path that calls it: "groceries/addGroceries".
const byPath = new Map(
	Object.entries(callable).flatMap(([module, functions]) =>
		Object.entries(functions).map(([name, run]): [string, Callable] => [
			`${module}/${name}`,
			{ run },
		]),
	),
)

const callInput = z.object({ data: z.unknown().optional() })

const refuse = (status: number, error: string) =>
	Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } })

// Calls one server function for a cook already known to be signed in. Each
// checks its own input and who is asking, as it does for the website. What it
// answers keeps its dates and undefineds, which plain JSON would lose.
export async function answerPhone(request: Request, path: string) {
	const call = byPath.get(path)

	if (!call) return refuse(404, 'not found')

	const input = callInput.safeParse(await request.json().catch(() => null))

	if (!input.success) return refuse(400, 'that request did not make sense')

	try {
		const answer = await call.run({ data: input.data.data })

		return Response.json(await toJSONAsync(answer), {
			headers: { 'cache-control': 'no-store' },
		})
	} catch (error) {
		// Said to the website's caller too: some of these are written for the
		// cook, such as a link that holds no recipe.
		// A failed query's message is the query, which is not.
		const says = error instanceof Error && !(error instanceof DrizzleQueryError)

		if (!says) Sentry.captureException(error)

		return refuse(500, says ? error.message : 'something went wrong')
	}
}
