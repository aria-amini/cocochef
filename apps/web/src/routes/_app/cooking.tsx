import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { Cooking } from '@/components/cooking'
import { signInFirst } from '@/lib/auth/functions'
import { listActiveCooking } from '@/lib/cooking/server'
import { homeNow } from '@/lib/home/server'
import { getRecipe } from '@/lib/recipes/server'

// A recipe being cooked, over the whole screen, with any other on the
// stove a tab away.
export const Route = createFileRoute('/_app/cooking')({
	staticData: { tabBar: 'none', header: 'never' },
	validateSearch: z.object({
		recipe: z.string().max(200).optional().catch(undefined),
	}),
	loaderDeps: ({ search }) => ({ recipe: search.recipe }),
	loader: async ({ deps, location }) => {
		const now = await homeNow()

		if (!now.signedIn) throw signInFirst(location)

		const active = await listActiveCooking()

		const ids = new Set([
			...(deps.recipe ? [deps.recipe] : []),
			...(now.cooking ? [now.cooking.recipeId] : []),
			...active.map((session) => session.recipeId),
			...now.plans.filter((plan) => plan.cooking).map((plan) => plan.recipeId),
		])

		const recipes = await Promise.all(
			[...ids].map((id) => getRecipe({ data: { id } })),
		)

		const dishes = recipes.flatMap((recipe) =>
			recipe
				? [
						{
							id: recipe.id,
							title: recipe.title,
							ingredients: recipe.ingredients,
							steps: recipe.steps,
						},
					]
				: [],
		)

		// Nothing to cook, or taken away since: home says what to do next.
		if (!dishes.length) throw redirect({ to: '/' })

		return { dishes }
	},
	head: () => ({ meta: [{ title: 'cooking · cocochef' }] }),
	component: CookingPage,
})

function CookingPage() {
	const { dishes } = Route.useLoaderData()
	const { recipe } = Route.useSearch()

	return <Cooking dishes={dishes} first={recipe} />
}
