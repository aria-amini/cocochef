import {
	CookingPotIcon,
	HouseIcon,
	JarLabelIcon,
	MagnifyingGlassIcon,
	ShoppingCartIcon,
} from '@phosphor-icons/react'
import { Link, useMatches, useRouterState } from '@tanstack/react-router'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { AccountMenu, tabClassName } from '@/components/account-menu'
import { AppName } from '@/components/app-name'
import { GroceryCount, GroceryTabIcon } from '@/components/grocery-badge'
import { markTabJump } from '@/lib/kept-match'
import { useScrollHidden } from '@/lib/use-scroll-reveal'
import { cn } from '@/lib/utils/ui'

const navItems = [
	{ label: 'home', name: 'home', icon: HouseIcon, to: '/' },
	{
		label: 'recipes',
		name: 'recipes',
		icon: CookingPotIcon,
		to: '/recipes',
	},
	{
		label: 'groceries',
		name: 'groceries',
		icon: ShoppingCartIcon,
		to: '/groceries',
	},
	{ label: 'pantry', name: 'pantry', icon: JarLabelIcon, to: '/pantry' },
] as const

type TabBarMode = 'none' | 'bar' | 'bar-own-fab'

// What a nav item does between a tap and the next page showing. It answers at
// once: pressed while the finger is down, then highlighted with a pulsing icon
// (the router marks the tapped link `data-transitioning` until the page is
// ready) so a slow load never reads as a dead tap.
const navFeedbackClassName =
	'group transition duration-100 active:bg-kitchen-yolk/60 motion-safe:press-95 data-[transitioning=transitioning]:bg-kitchen-yolk/30'

const navIconFeedbackClassName =
	'group-data-[transitioning=transitioning]:animate-pulse motion-reduce:animate-none'

let hiders = 0

const hiderListeners = new Set<() => void>()

function subscribeToHiders(listener: () => void) {
	hiderListeners.add(listener)

	return () => hiderListeners.delete(listener)
}

// A screen that pins its own bottom actions calls this while they are showing.
export function useHideTabBar(hide: boolean) {
	useEffect(() => {
		if (!hide) return

		hiders++
		hiderListeners.forEach((listener) => listener())

		return () => {
			hiders--
			hiderListeners.forEach((listener) => listener())
		}
	}, [hide])
}

// Every page inside the app shell gets the tab bar. A route opts out, or makes
// room for a round button of its own, with its `tabBar` static data; the deepest match
// decides. A screen that pins its own bottom actions only while editing calls
// useHideTabBar.
export function useTabBar(): TabBarMode {
	const matches = useMatches()

	const hidden = useSyncExternalStore(
		subscribeToHiders,
		() => hiders > 0,
		() => false,
	)

	if (!matches.some((match) => match.routeId === '/_app')) return 'none'

	let mode: 'none' | 'own-fab' | undefined

	for (const match of matches) mode = match.staticData?.tabBar ?? mode

	if (mode === 'none' || hidden) return 'none'

	return mode === 'own-fab' ? 'bar-own-fab' : 'bar'
}

// The tab a recipe's page was opened from: home for one found there, my
// recipes for one off the shelf. A web recipe has one address however it was
// reached, so its address alone can't say. Kept in the browser only.
let openedFrom: 'home' | 'recipes' | undefined

// The tab a page belongs to. A recipe's page, wherever its address, lights
// the tab it was opened from; reached straight from a link, a recipe of the
// shelf's own (/recipes/…) lights recipes and any other home.
function useActiveTab(): (typeof navItems)[number]['label'] | undefined {
	const matches = useMatches()

	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	})

	useEffect(() => {
		if (pathname === '/') openedFrom = 'home'
		else if (pathname === '/recipes') openedFrom = 'recipes'
	}, [pathname])

	if (!matches.some((match) => match.routeId === '/_app')) return undefined

	if (pathname === '/settings') return undefined

	// Someone's public page belongs to no tab, yours included.
	if (matches.some((match) => match.routeId === '/_app/$handle/'))
		return undefined

	if (pathname === '/') return 'home'

	if (pathname === '/groceries') return 'groceries'

	if (pathname === '/pantry' || pathname.startsWith('/pantry/')) return 'pantry'

	if (pathname === '/recipes') return 'recipes'

	return openedFrom ?? (pathname.startsWith('/recipes/') ? 'recipes' : 'home')
}

// The on-screen keyboard shoves fixed bars up over the field being typed in,
// so the tab bar steps aside while a text field has focus.
function useTyping() {
	const [typing, setTyping] = useState(false)

	useEffect(() => {
		const update = () =>
			setTimeout(
				() =>
					setTyping(
						document.activeElement?.matches(
							'textarea, select, input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=file])',
						) ?? false,
					),
				0,
			)

		document.addEventListener('focusin', update)
		document.addEventListener('focusout', update)

		return () => {
			document.removeEventListener('focusin', update)
			document.removeEventListener('focusout', update)
		}
	}, [])

	return typing
}

// Whether the tab bar is on screen, for what has to sit above it.
export function useTabBarVisible() {
	const mode = useTabBar()
	const typing = useTyping()

	return mode !== 'none' && !typing
}

export function AppNav() {
	return (
		<>
			<MobileHeader />
			<TopBar />
			<TabBar />
		</>
	)
}

// Where the header's search sits, on a wide screen: past the name and the
// tabs, up to the account. Home lays its own box over the same place.
const barClassName = 'mx-auto flex h-18 max-w-6xl items-center px-10'

const barSearchClassName = 'ml-6 min-w-0 flex-1'

const barNameClassName =
	'font-heading mr-4 shrink-0 rounded-md text-2xl font-extrabold tracking-tight'

// The app's header on a wide screen: its name, the tabs, a search from any
// page, and the account, in the blue a phone's pages open with.
function TopBar() {
	const tab = useActiveTab()
	const home = useHomeTarget()
	const matches = useMatches()

	// Under a page's own search box, the link is only there to hold its place.
	const covered = matches.some((match) => match.staticData?.ownSearch)

	// Fixed, as home's search box over it is: were it sticky, a scroll that
	// bounces past the page's end would move it and leave the box behind.
	return (
		<>
			<div className="hidden h-18 shrink-0 md:block" />
			<header className="bg-frame text-frame-foreground fixed inset-x-0 top-0 z-20 hidden md:block">
				<div className={barClassName}>
					<div className="flex w-sm shrink-0 items-center lg:w-xl">
						<Link {...home} aria-label="cocochef" className={barNameClassName}>
							<AppName />
						</Link>
						<nav aria-label="Primary" className="flex items-center gap-1">
							{navItems.map(({ label, name, to }) => {
								const active = tab === label

								return (
									<Link
										key={to}
										{...(to === '/' ? home : tabTarget(to, active))}
										aria-current={active ? 'page' : undefined}
										className={cn(
											navFeedbackClassName,
											'focus-visible:outline-frame-foreground flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold lg:px-3 lg:text-base',
											active
												? 'bg-kitchen-yolk text-foreground'
												: 'hover:bg-frame-foreground/15',
										)}
									>
										{name}
										{label === 'groceries' ? <GroceryCount /> : null}
									</Link>
								)
							})}
						</nav>
					</div>
					<Link
						to="/"
						search={{ q: '' }}
						inert={covered}
						className={cn(
							barSearchClassName,
							'bg-card text-muted-foreground flex h-12 items-center gap-2.5 rounded-xl px-4 text-base',
						)}
					>
						<MagnifyingGlassIcon
							size={20}
							weight="bold"
							aria-hidden
							className="text-foreground shrink-0"
						/>
						<span className="truncate">search any recipe</span>
					</Link>
					<div className="ml-4 flex w-14 shrink-0 justify-end">
						<AccountMenu />
					</div>
				</div>
			</header>
		</>
	)
}

// Home's own search box: in the page's blue on a phone, and in the header,
// over its link to here, on a wide screen.
export function InTopBar({ children }: { children: React.ReactNode }) {
	return (
		<div className="md:pointer-events-none md:fixed md:inset-x-0 md:top-0 md:z-30">
			<div className="md:mx-auto md:flex md:h-18 md:max-w-6xl md:items-center md:px-10">
				<div className="hidden w-sm shrink-0 md:block lg:w-xl" />
				<div className="md:pointer-events-auto md:ml-6 md:min-w-0 md:flex-1">
					{children}
				</div>
				<div className="ml-4 hidden w-14 shrink-0 md:block" />
			</div>
		</div>
	)
}

// The account is a rare visit, so on phones it lives in a slim header instead of
// taking a tab.
function MobileHeader() {
	const mode = useTabBar()
	const matches = useMatches()
	const hidden = useScrollHidden()
	const home = useHomeTarget()

	// A page that leads with its own back bar has no use for the header.
	if (mode === 'none' || matches.some((match) => match.staticData?.header))
		return null

	return (
		// The same bar as a page's way back: the account in the same corner,
		// out of the way while reading down, back on the way up.
		<header
			className={cn(
				'bg-frame text-frame-foreground sticky top-[env(safe-area-inset-top,0px)] z-20 flex min-h-14 items-center justify-between px-6 motion-safe:transition-transform md:hidden',
				hidden && '-translate-y-full',
			)}
		>
			<Link
				{...home}
				aria-label="cocochef"
				className="font-heading flex min-h-11 items-center gap-2 rounded-md text-xl font-extrabold tracking-tight"
			>
				<AppName />
			</Link>
			<AccountMenu />
		</header>
	)
}

// Home opens clean, with no search and from its top, however it was left; back
// still finds the search. Tapped while on it, it takes the search's place.
export function useHomeTarget() {
	const there = useRouterState({
		select: (state) => state.location.pathname === '/',
	})

	return {
		to: '/',
		search: {},
		state: () => ({ homeStart: Date.now() }),
		replace: there,
	} as const
}

// Any other tab returns to where it was left, as a phone's tab bar does; tapped while
// it is already shown, it goes back to its top.
function tabTarget(to: (typeof navItems)[number]['to'], active: boolean) {
	return {
		to,
		resetScroll: false,
		onClick: () => {
			if (active) window.scrollTo({ top: 0, behavior: 'smooth' })
			else markTabJump()
		},
	} as const
}

// Thumb-reach navigation on phones: the two places you go.
function TabBar() {
	const visible = useTabBarVisible()
	const tab = useActiveTab()
	const home = useHomeTarget()

	if (!visible) return null

	return (
		<>
			<nav
				aria-label="Primary"
				className="border-border bg-background pb-safe fixed inset-x-0 bottom-0 z-20 flex items-stretch gap-1 border-t px-1 pt-1 md:hidden"
			>
				{navItems.map(({ label, name, icon: Icon, to }) => {
					const active = tab === label

					return (
						<Link
							key={to}
							{...(to === '/' ? home : tabTarget(to, active))}
							aria-current={active ? 'page' : undefined}
							className={cn(
								tabClassName,
								navFeedbackClassName,
								'reach-bar rounded-xl',
								active ? 'bg-kitchen-yolk/50' : 'text-muted-foreground',
							)}
						>
							<span
								className={cn(
									'relative grid h-6 w-8 place-items-center',
									navIconFeedbackClassName,
								)}
							>
								{label === 'groceries' ? (
									<GroceryTabIcon
										icon={Icon}
										size={22}
										weight={active ? 'fill' : 'regular'}
									/>
								) : (
									<Icon
										size={22}
										weight={active ? 'fill' : 'regular'}
										aria-hidden
									/>
								)}
							</span>
							{name}
							{label === 'groceries' ? <GroceryCount onIcon /> : null}
						</Link>
					)
				})}
			</nav>
		</>
	)
}
