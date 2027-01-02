import { Menu } from '@base-ui/react/menu'
import { groceryChanges } from '@cocochef/shared/groceries/in-turn'
import { useAvatarUrl } from '@cocochef/shared/use-avatar-url'
import {
	GearIcon,
	SignInIcon,
	SignOutIcon,
	UserCircleIcon,
	UserPlusIcon,
} from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { Avatar } from '@/components/avatar'
import { authClient } from '@/lib/auth/client'
import { cn } from '@/lib/utils/ui'

export const tabClassName =
	'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold focus-visible:-outline-offset-2 '

// A small icon in the blue at the top: the account is a rare visit, and not
// worth a tab. Never the cook's own picture, whose colors may clash with the
// blue; the menu it opens has that.
const triggerClassName =
	'relative -mr-1 flex h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-transparent px-1 text-sm font-semibold whitespace-nowrap'

const interactiveClassName =
	'hover:bg-frame-foreground/15 data-popup-open:bg-frame-foreground/15'

const itemClassName =
	'flex w-full cursor-default items-center gap-2.5 px-3 py-2.5 text-xs font-semibold outline-none select-none data-highlighted:bg-kitchen-yolk/40'

const AccountIcon = () => <UserCircleIcon size={34} weight="fill" aria-hidden />

export function AccountMenu() {
	// The session refreshes itself when anything signs in or out, so no page
	// change asks for it again. Asking on every navigation (and every touch,
	// which preloads) briefly swapped this button for its placeholder while
	// signed out, and iPhone Safari drops a tap's click when the page changes
	// under the finger.
	const session = authClient.useSession()
	const user = session.data?.user
	const avatarUrl = useAvatarUrl(user?.image)

	if (session.isPending) {
		return (
			<div aria-hidden className={triggerClassName}>
				<AccountIcon />
			</div>
		)
	}

	if (!user) {
		return (
			<Link
				to="/auth/login"
				className={cn(triggerClassName, interactiveClassName)}
			>
				sign in
			</Link>
		)
	}

	// Signing out would throw away what they made, so they aren't offered it.
	if (user.isAnonymous)
		return (
			<AccountMenuShell
				label="Account"
				trigger={<AccountIcon />}
				header={
					<>
						<p className="text-sm font-bold">guest</p>
						<p className="text-muted-foreground mt-1 text-xs font-semibold">
							your kitchen is only saved in this browser.
						</p>
					</>
				}
			>
				<Menu.LinkItem
					className={itemClassName}
					render={<Link to="/auth/signup" />}
				>
					<UserPlusIcon size={16} weight="bold" aria-hidden />
					create an account
				</Menu.LinkItem>
				<Menu.LinkItem
					className={itemClassName}
					render={<Link to="/auth/login" />}
				>
					<SignInIcon size={16} weight="bold" aria-hidden />
					sign in
				</Menu.LinkItem>
				<Menu.LinkItem
					className={itemClassName}
					render={<Link to="/settings" />}
				>
					<GearIcon size={16} weight="bold" aria-hidden />
					settings
				</Menu.LinkItem>
			</AccountMenuShell>
		)

	return (
		<AccountMenuShell
			label="Account"
			trigger={<AccountIcon />}
			header={
				<div className="flex items-center gap-3">
					<Avatar src={avatarUrl} size="lg" />
					<div className="min-w-0">
						<p className="truncate text-sm font-bold">{user.name}</p>
						<p className="text-muted-foreground mt-1 truncate text-xs font-semibold">
							{user.email}
						</p>
					</div>
				</div>
			}
		>
			<Menu.LinkItem className={itemClassName} render={<Link to="/settings" />}>
				<GearIcon size={16} weight="bold" aria-hidden />
				settings
			</Menu.LinkItem>
			<SignOutItem />
		</AccountMenuShell>
	)
}

// The account, in the blue at the top of a phone's page; on wide screens it
// is in the header.
export function PhoneAccount() {
	return (
		<div className="shrink-0 md:hidden">
			<AccountMenu />
		</div>
	)
}

function AccountMenuShell({
	label,
	trigger,
	header,
	children,
}: {
	label: string
	trigger: ReactNode
	header: ReactNode
	children: ReactNode
}) {
	return (
		<Menu.Root>
			<Menu.Trigger
				aria-label={label}
				className={cn(triggerClassName, interactiveClassName)}
			>
				{trigger}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner className="z-50" align="end" sideOffset={6}>
					<Menu.Popup className="floating bg-background w-64 overflow-hidden outline-none">
						<div className="border-border border-b px-3 py-3">{header}</div>
						<div className="flex flex-col py-1">{children}</div>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	)
}

function SignOutItem() {
	const [signingOut, setSigningOut] = useState(false)

	const signOut = async () => {
		setSigningOut(true)

		try {
			const { error } = await authClient.signOut()

			if (error) throw new Error(error.message)
			groceryChanges.forget()
			// A full load, not a navigation: the router's cached and preloaded
			// pages and the query cache were read for this account.
			window.location.assign('/')
		} catch {
			toast.error("couldn't sign you out — try again")
		} finally {
			setSigningOut(false)
		}
	}

	return (
		<Menu.Item
			className={cn(itemClassName, 'data-disabled:opacity-50')}
			disabled={signingOut}
			onClick={() => void signOut()}
		>
			<SignOutIcon size={16} weight="bold" aria-hidden />
			{signingOut ? 'signing out…' : 'sign out'}
		</Menu.Item>
	)
}
