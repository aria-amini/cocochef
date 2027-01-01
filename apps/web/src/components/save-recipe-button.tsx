import { useSaveRecipe } from '@cocochef/shared/recipes/use-save'
import { BookmarkSimpleIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter, useRouterState } from '@tanstack/react-router'
import { useEffect, useEffectEvent, useState } from 'react'
import { toast } from 'sonner'

import { AuthDialog } from '@/components/auth-dialog'
import { DeleteRecipeDialog } from '@/components/delete-recipe-dialog'
import { Button } from '@/components/ui/button'
import { rememberAfterSignIn, takeAfterSignIn } from '@/lib/auth/after-sign-in'
import { authClient } from '@/lib/auth/client'
import { getRecipe, saveRecipe } from '@/lib/recipes/server'
import { cn } from '@/lib/utils/ui'

// Keeping someone else's recipe, by its page's other changes: a bare mark, filled
// in once it's kept.
export function SaveRecipeButton({
	recipe,
	onAuthenticated,
}: {
	onAuthenticated?: () => void
	recipe: { id: string; title: string; saved?: boolean | undefined }
}) {
	const session = authClient.useSession()
	const account = session.data?.user
	const client = useQueryClient()
	const router = useRouter()

	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	})

	const [authOpen, setAuthOpen] = useState(false)
	const [confirming, setConfirming] = useState(false)
	const [pending, setPending] = useState(false)

	const query = useQuery({
		queryKey: ['recipe', recipe.id, account?.id],
		queryFn: () => getRecipe({ data: { id: recipe.id } }),
		enabled: recipe.saved === undefined && !!account,
	})

	const owned = query.data?.owned ?? false
	const signedIn = !!account

	async function refresh() {
		// Drops a reload already under way, like the one sign-in starts, which
		// read the recipe before this change.
		//
		// Sync: resolves once the page is read again, not as the read starts,
		// so a save shown at the tap stays shown until the page agrees.
		await Promise.all([
			router.invalidate({ sync: true }),
			client.invalidateQueries({ queryKey: ['shelf'] }),
			client.invalidateQueries({ queryKey: ['recipe', recipe.id] }),
		])
	}

	const { saved, updating, toggle } = useSaveRecipe(
		{ id: recipe.id, saved: query.data?.saved ?? recipe.saved ?? false },
		refresh,
	)

	// Finishes the save a visitor asked for before signing in. The account they
	// signed into may already have it, or may be its author, so ask again
	// rather than trust what the page knew while signed out.
	const finishSave = useEffectEvent(async () => {
		setPending(true)

		try {
			const fresh = await getRecipe({ data: { id: recipe.id } })

			if (!fresh) throw new Error('recipe unavailable')

			if (!fresh.owned && !fresh.saved)
				await saveRecipe({ data: { id: recipe.id } })
			await refresh()

			if (!fresh.owned) toast.success('saved to your recipes')
		} catch {
			toast.error("couldn't save that recipe — try again")
		} finally {
			setPending(false)
		}
	})

	// Runs on the email path once the dialog's sign-in lands, and on the Google
	// path when the page loads again signed in.
	useEffect(() => {
		if (signedIn && takeAfterSignIn({ action: 'save', recipeId: recipe.id }))
			// It syncs with session storage and the session, both outside React.
			// oxlint-disable-next-line react/set-state-in-effect
			void finishSave()
	}, [signedIn, recipe.id])

	if (owned) return null

	const disabled =
		pending ||
		updating ||
		session.isPending ||
		(signedIn && recipe.saved === undefined && query.isPending)

	const press = () => {
		if (!signedIn) {
			rememberAfterSignIn({ action: 'save', recipeId: recipe.id })
			setAuthOpen(true)
		} else if (saved) setConfirming(true)
		else toggle()
	}

	return (
		<>
			<Button
				size="icon-lg"
				variant="ghost"
				aria-label={`${saved ? 'unsave' : 'save'} ${recipe.title}`}
				title={saved ? 'saved' : 'save'}
				aria-pressed={saved}
				disabled={disabled}
				onClick={press}
			>
				<BookmarkSimpleIcon
					weight={saved ? 'fill' : 'bold'}
					aria-hidden
					className={cn('size-5', saved && 'text-kitchen-eggplant')}
				/>
			</Button>
			<AuthDialog
				open={authOpen}
				onOpenChange={setAuthOpen}
				redirect={pathname}
				onSuccess={() => {
					onAuthenticated?.()
					void router.invalidate()
				}}
			/>
			<DeleteRecipeDialog
				open={confirming}
				onOpenChange={setConfirming}
				recipeId={recipe.id}
				title={recipe.title}
				shared
				pending={false}
				onConfirm={(groceries) => {
					setConfirming(false)
					toggle(groceries)
				}}
			/>
		</>
	)
}
