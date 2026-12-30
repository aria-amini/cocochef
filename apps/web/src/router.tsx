import * as Sentry from '@sentry/tanstackstart-react'
import { createRouter } from '@tanstack/react-router'

import { NotFoundComponent, ServerErrorComponent } from '@/components/errors'
import { pendingOptions } from '@/components/page-pending'
import { loadNewCodeAfterDeploys } from '@/lib/utils/new-code'
import { createQueryClient } from '@/lib/utils/query'

import { routeTree } from './routeTree.gen'

export const getRouter = () => {
	const queryClient = createQueryClient()

	const router = createRouter({
		routeTree,
		...pendingOptions,
		scrollRestoration: true,
		// Back lands where it left off, and a new page at its top, at once:
		// the page's smooth scrolling is for links within a page, and a glide
		// down a long list on the way back reads as the page loading again.
		scrollRestorationBehavior: 'instant',
		// A page starts loading when a finger touches its link (or a pointer
		// rests on it), so the tap lands on data already on its way. Loaders
		// call server functions directly, so a preload is kept for the router's
		// default 30 seconds and the tap uses it instead of reading again.
		defaultPreload: 'intent',
		context: { queryClient },
		defaultErrorComponent: ServerErrorComponent,
		defaultNotFoundComponent: NotFoundComponent,
	})

	if (!router.isServer) {
		loadNewCodeAfterDeploys(router)
		Sentry.addIntegration(
			Sentry.tanstackRouterBrowserTracingIntegration(router),
		)
	}

	return router
}

declare module '@tanstack/react-router' {
	// Pages sit inside the app shell by default; a route says what it changes.
	interface StaticDataRouteOption {
		// 'none' when the page pins its own bottom actions; 'own-fab' when the
		// page floats an add button of its own above the tab bar.
		tabBar?: 'none' | 'own-fab'
		// 'none' when the page leads with its own back bar on phones; 'never'
		// when it has the whole screen, wide too.
		header?: 'none' | 'never'
		// Puts a search of its own over the one in the wide header.
		ownSearch?: true
	}

	interface HistoryState {
		// A whole recipe pasted into the one box, for the new recipe page to sort.
		pasted?: string
		// The search a recipe was opened from, to go back to its results; empty
		// when it was home's list before anything was asked.
		foundBy?: string
		// When home was asked for by its name or tab, which starts it clean.
		homeStart?: number
		// Open the recipe straight in the editor, such as a copy made to edit.
		editing?: boolean
	}
}
