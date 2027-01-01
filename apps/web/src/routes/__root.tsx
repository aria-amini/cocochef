import { CheckCircleIcon, XIcon } from '@phosphor-icons/react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import {
	HeadContent,
	Outlet,
	Scripts,
	createRootRouteWithContext,
} from '@tanstack/react-router'
import { Toaster } from 'sonner'
import { ENV } from 'varlock/env'

import { useTabBarVisible } from '@/components/app-nav'
import { keepEarlyTap } from '@/lib/early-tap'

import appCss from '../styles.css?url'

// Clears the tab bar, which shows below the md breakpoint. Sonner's own mobile
// offset stops at 600px, so the desktop offset is put back from md up in
// styles.css.
const tabBarOffset = 'calc(5rem + env(safe-area-inset-bottom))'

export const Route = createRootRouteWithContext<{
	queryClient: QueryClient
}>()({
	// Beta shows the same public pages as the real site, so it and the previews
	// stay out of search engines.
	headers: () =>
		ENV.APP_ENV === 'preview'
			? { 'X-Robots-Tag': 'noindex, nofollow' }
			: undefined,
	head: () => ({
		meta: [
			{ charSet: 'utf-8' },
			{
				name: 'viewport',
				content: 'width=device-width, initial-scale=1, viewport-fit=cover',
			},
			{ title: 'cocochef' },
			{
				name: 'description',
				content:
					'every recipe you love, on one shelf. find a recipe, save it, and cook from one clean page.',
			},
			{ property: 'og:title', content: 'cocochef' },
			{
				property: 'og:description',
				content: 'every recipe you love, on one shelf.',
			},
		],
		links: [
			{ rel: 'stylesheet', href: appCss },
			{ rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
			{
				rel: 'icon',
				type: 'image/png',
				href: '/icon-192.png',
				sizes: '192x192',
			},
			{ rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
		],
		scripts: [{ children: keepEarlyTap }],
	}),
	component: RootComponent,
})

function RootComponent() {
	const tabBar = useTabBarVisible()

	const { queryClient } = Route.useRouteContext()

	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				<QueryClientProvider client={queryClient}>
					<Outlet />
				</QueryClientProvider>
				<Toaster
					position="top-right"
					closeButton
					{...(tabBar && {
						offset: { bottom: tabBarOffset },
						mobileOffset: { bottom: tabBarOffset },
					})}
					// Done is said with a small check, not a green slab; only a
					// failure is loud.
					icons={{
						close: <XIcon size={16} weight="bold" aria-hidden />,
						success: (
							<CheckCircleIcon
								size={18}
								weight="fill"
								aria-hidden
								className="text-kitchen-basil shrink-0"
							/>
						),
					}}
					toastOptions={{
						unstyled: true,
						closeButtonAriaLabel: 'dismiss',
						classNames: {
							toast:
								'floating bg-card text-foreground font-sans flex w-full items-center gap-3 px-4 py-3 text-sm font-semibold overflow-hidden',
							// Forced, or the toast's own ink wins and can't be read on red.
							error: 'bg-kitchen-tomato text-background!',
							// The words take the room, so the buttons sit together.
							content: 'min-w-0 flex-1',
							// Undo is a button to reach for, not a word in the line.
							actionButton:
								'border-input hover:bg-muted/60 ml-auto min-h-9 shrink-0 rounded-md border px-3 text-sm font-semibold transition-colors',
							// Sonner draws it first; it goes last, past any undo. In the
							// toast's own ink, so it shows on a failure's red too.
							closeButton:
								'order-last -my-1.5 -mr-2 grid size-8 shrink-0 place-items-center rounded-md opacity-70 transition-opacity hover:opacity-100',
							// A question's other answer sits beside it, quieter.
							cancelButton:
								'text-muted-foreground hover:bg-muted/60 hover:text-foreground min-h-9 shrink-0 rounded-md px-3 text-sm font-semibold transition-colors',
						},
					}}
				/>
				<Scripts />
			</body>
		</html>
	)
}
