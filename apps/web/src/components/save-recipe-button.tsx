import { useSaveRecipe } from '@cocochef/shared/recipes/use-save'
import { BookmarkSimpleIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'

import { DeleteRecipeDialog } from '@/components/delete-recipe-dialog'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth/client'
import { getRecipe } from '@/lib/recipes/server'
import { cn } from '@/lib/utils/ui'

// Keeping someone else's recipe, by its page's other changes: a bare mark, filled
// in once it's kept.
export function SaveRecipeButton({
	recipe,
}: {
	recipe: { id: string; title: string; saved?: boolean | undefined }
}) {
	const session = authClient.useSession()
	const account = session.data?.user
	const client = useQueryClient()
	const router = useRouter()

	const [confirming, setConfirming] = useState(false)

	const query = useQuery({
		queryKey: ['recipe', recipe.id, account?.id],
		queryFn: () => getRecipe({ data: { id: recipe.id } }),
		enabled: recipe.saved === undefined && !!account,
	})

	const owned = query.data?.owned ?? false

	async function refresh() {
		// Drops a reload already under way, which read the recipe before this change.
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

	if (owned) return null

	const disabled =
		updating ||
		session.isPending ||
		(!!account && recipe.saved === undefined && query.isPending)

	const press = () => {
		if (saved) setConfirming(true)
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
