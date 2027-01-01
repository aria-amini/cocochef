import { planQuery } from '@cocochef/shared/cooking/use-plans'
import { cookingQuery } from '@cocochef/shared/cooking/use-ticks'
import { groceryCountKey } from '@cocochef/shared/groceries/added'
import { pantryQuery } from '@cocochef/shared/pantry/use-pantry'
import type { QueryClient } from '@tanstack/react-query'

// What a recipe's page reads to say what's home and what's next, asked for when a
// finger touches its link rather than once the page is drawn. Only what hasn't been
// read yet: the page reads the rest again itself.
export function readAhead(client: QueryClient, recipeId: string) {
	// The tab bar counts the list of whoever is signed in, and of nobody else.
	const counts = client.getQueriesData({ queryKey: groceryCountKey })

	if (counts.every(([, count]) => count === undefined)) return

	const once = { staleTime: Number.POSITIVE_INFINITY }

	void client.prefetchQuery({ ...pantryQuery, ...once })
	void client.prefetchQuery({ ...planQuery(recipeId), ...once })
	void client.prefetchQuery({ ...cookingQuery(recipeId), ...once })
}
