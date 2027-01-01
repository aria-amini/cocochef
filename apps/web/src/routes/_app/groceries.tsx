import { createFileRoute } from '@tanstack/react-router'

import { KitchenPage } from '@/components/kitchen-page'
import { KitchenPending } from '@/components/page-pending'
import { useKeptMatch } from '@/lib/kept-match'
import { kitchenSearch, loadKitchen } from '@/lib/pantry/load-kitchen'

// The grocery list: what the kitchen needs, by aisle, ticked off in the shop.
export const Route = createFileRoute('/_app/groceries')({
	// Adding floats above the tab bar on phones, as on the shelf.
	staticData: { tabBar: 'own-fab', header: 'none' },
	validateSearch: kitchenSearch,
	loader: loadKitchen,
	// What home adds and ticks isn't in a page read at the hover before it.
	preloadStaleTime: 0,
	head: () => ({ meta: [{ title: 'groceries · cocochef' }] }),
	pendingComponent: GroceriesPending,
	component: GroceriesPage,
})

function GroceriesPending() {
	return <KitchenPending view="groceries" />
}

function GroceriesPage() {
	const { loaderData, search } = useKeptMatch(Route.id)

	return <KitchenPage view="groceries" loaded={loaderData} search={search} />
}
