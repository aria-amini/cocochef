import { createFileRoute } from '@tanstack/react-router'

import { KitchenPage } from '@/components/kitchen-page'
import { KitchenPending } from '@/components/page-pending'
import { useKeptMatch } from '@/lib/kept-match'
import { kitchenSearch, loadKitchen } from '@/lib/pantry/load-kitchen'

// What the kitchen has: what to use first, what came in last, and each spot.
export const Route = createFileRoute('/_app/pantry/')({
	// Adding floats above the tab bar on phones, as on the shelf.
	staticData: { tabBar: 'own-fab', header: 'none' },
	validateSearch: kitchenSearch,
	loader: loadKitchen,
	// What home adds and ticks isn't in a page read at the hover before it.
	preloadStaleTime: 0,
	head: () => ({ meta: [{ title: 'pantry · cocochef' }] }),
	pendingComponent: PantryPending,
	component: PantryPage,
})

function PantryPending() {
	return <KitchenPending view="pantry" />
}

function PantryPage() {
	const { loaderData, search } = useKeptMatch(Route.id)

	return <KitchenPage view="pantry" loaded={loaderData} search={search} />
}
