import {
	DownloadSimpleIcon,
	PencilSimple,
	ShareNetworkIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useState } from 'react'

import { useHideTabBar } from '@/components/app-nav'
import { useEditShared } from '@/components/edit-shared-button'
import { BackBar, BackLink, BackToSearch } from '@/components/page'
import { RecipeEditor } from '@/components/recipe-editor'
import { RecipeMenu } from '@/components/recipe-menu'
import { RecipeReader } from '@/components/recipe-reader'
import { RecipeSharing } from '@/components/recipe-sharing'
import { exportRecipe } from '@/components/recipe-transfer'
import { SaveRecipeButton } from '@/components/save-recipe-button'
import { authClient } from '@/lib/auth/client'
import { getRecipe } from '@/lib/recipes/server'
import { getMyRecipeShare } from '@/lib/sharing/server'
import { shareLink } from '@/lib/utils/share-link'
import { cn } from '@/lib/utils/ui'

export type Recipe = NonNullable<Awaited<ReturnType<typeof getRecipe>>>

// A recipe on its own page: read, cooked from, edited in place.
export function RecipeDetail({ recipe }: { recipe: Recipe }) {
	const navigate = useNavigate()

	// Opened from a search, the way back is to its results.
	const foundBy = useRouterState({
		select: (state) => state.location.state.foundBy,
	})

	// A recipe you are writing stays in the editor until it is finished.
	const editRequested = useRouterState({
		select: (state) => state.location.state.editing === true,
	})

	// Someone else's recipe opens in the editor only when asked; saving a change
	// there makes the cook's own copy.
	const [editing, setEditing] = useState(
		(recipe.owned && !recipe.finalizedAt) || editRequested,
	)

	useHideTabBar(editing)

	return (
		<main
			className={cn(
				'bg-background text-foreground min-h-dvh min-w-0 flex-1 p-6 md:p-10',
			)}
		>
			<div className={cn('mx-auto', editing ? 'max-w-2xl' : 'max-w-5xl')}>
				<BackBar
					over={!editing && !!recipe.imageUrl}
					end={
						editing ? undefined : (
							<RecipeTools recipe={recipe} onEdit={() => setEditing(true)} />
						)
					}
				>
					{foundBy === undefined ? (
						<BackLink to="/recipes">back to recipes</BackLink>
					) : (
						<BackToSearch query={foundBy} />
					)}
				</BackBar>
				{editing ? (
					<>
						<RecipeEditor
							key={recipe.id}
							recipe={recipe}
							onDone={(recipeId) => {
								// Moving to the copy must not leave the editor open there.
								setEditing(false)

								// An edit the address asked for leaves that entry, so going
								// back or reloading does not open the editor again; a
								// published recipe goes back to its readable page.
								if (recipeId !== recipe.id || editRequested)
									void navigate({
										to: '/recipes/$recipeId',
										params: { recipeId },
										replace: editRequested,
									})
							}}
						/>
					</>
				) : (
					<>
						<RecipeView key={recipe.id} recipe={recipe} />
					</>
				)}
			</div>
		</main>
	)
}

function RecipeView({ recipe }: { recipe: Recipe }) {
	const account = authClient.useSession().data?.user

	const share = useQuery({
		queryKey: ['recipe-share', account?.id, recipe.id],
		queryFn: () => getMyRecipeShare({ data: { id: recipe.id } }),
		enabled: recipe.owned && !!account,
	})

	return (
		<RecipeReader
			recipe={recipe}
			shop
			cover
			save={recipe.owned ? undefined : <SaveRecipeButton recipe={recipe} />}
			status={{
				saved: recipe.saved && !recipe.owned,
				visibility: recipe.owned
					? (share.data?.visibility ?? recipe.visibility) === 'public'
						? 'public'
						: 'private'
					: undefined,
			}}
			authorship={
				recipe.originalAuthorName
					? `copied from ${recipe.originalAuthorName}`
					: recipe.authorName
						? `${recipe.sourceUrl ? 'shared' : 'created'} by ${recipe.authorName}`
						: undefined
			}
		/>
	)
}

// Across from the way back, folded behind "⋯": changing the recipe, and
// sharing one's own.
function RecipeTools({
	recipe,
	onEdit,
}: {
	recipe: Recipe
	onEdit: () => void
}) {
	const [sharing, setSharing] = useState(false)
	const { publicPath } = recipe
	const shared = useEditShared({ recipeId: recipe.id, onEdit })

	return (
		<>
			<RecipeMenu
				items={[
					recipe.owned
						? {
								key: 'edit',
								label: 'edit',
								icon: PencilSimple,
								onSelect: onEdit,
							}
						: {
								key: 'edit',
								label: 'edit a copy',
								icon: PencilSimple,
								onSelect: shared.edit,
								disabled: shared.pending,
							},
					...(recipe.owned && recipe.finalizedAt
						? [
								{
									key: 'share',
									label: 'share',
									icon: ShareNetworkIcon,
									onSelect: () => setSharing(true),
								},
								{
									key: 'export',
									label: 'save as a file',
									icon: DownloadSimpleIcon,
									onSelect: () => void exportRecipe(recipe),
								},
							]
						: []),
					// Everyone can read it already, so there's nothing to choose.
					...(!recipe.owned && publicPath
						? [
								{
									key: 'share',
									label: 'share',
									icon: ShareNetworkIcon,
									onSelect: () => void shareLink(publicPath, recipe.title),
								},
							]
						: []),
				]}
			/>
			{recipe.owned ? null : shared.dialog}
			{recipe.owned && recipe.finalizedAt ? (
				<RecipeSharing
					recipe={recipe}
					open={sharing}
					onOpenChange={setSharing}
				/>
			) : null}
		</>
	)
}
