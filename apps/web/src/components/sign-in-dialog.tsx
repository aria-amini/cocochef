import { useRouter, useRouterState } from '@tanstack/react-router'

import { AuthDialog } from '@/components/auth-dialog'

// A visitor's way in from a recipe, and back to it.
export function SignInDialog({
	open,
	onOpenChange,
}: {
	open: boolean
	onOpenChange: (open: boolean) => void
}) {
	const router = useRouter()

	const pathname = useRouterState({
		select: (now) => now.location.pathname,
	})

	return (
		<AuthDialog
			open={open}
			onOpenChange={onOpenChange}
			redirect={pathname}
			// Signed in, the page loads again as the account sees it.
			onSuccess={() => void router.invalidate()}
		/>
	)
}
