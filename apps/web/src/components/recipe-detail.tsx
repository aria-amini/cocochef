import {
	DownloadSimpleIcon,
	PencilSimple,
	ShareNetworkIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { useHideTabBar } from '@/components/app-nav'
import { BackBar, BackLink, BackToSearch } from '@/components/page'
import { EditorPending } from '@/components/page-pending'
import { RecipeMenu } from '@/components/recipe-menu'
import { RecipeReader } from '@/components/recipe-reader'
import { RecipeSharing } from '@/components/recipe-sharing'
import { SaveRecipeButton } from '@/components/save-recipe-button'
import { SignInDialog } from '@/components/sign-in-dialog'
import { authClient } from '@/lib/auth/client'
import { getRecipe } from '@/lib/recipes/server'
import { useEditShared } from '@/lib/recipes/use-edit-shared'
import { getMyRecipeShare } from '@/lib/sharing/server'
import { shareLink } from '@/lib/utils/share-link'
import { cn } from '@/lib/utils/ui'

// Most recipes are opened to be read, so the editor comes after the page.
const loadEditor = () => import('@/components/recipe-editor')

const RecipeEditor = lazy(async () => ({
	default: (await loadEditor()).RecipeEditor,
}))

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

	// Ready by the time one's own recipe is edited.
	useEffect(() => {
		if (!recipe.owned) return

		const timer = setTimeout(() => void loadEditor().catch(() => {}), 2000)

		return () => clearTimeout(timer)
	}, [recipe.owned])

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
							<>
								{recipe.owned ? null : <SaveRecipeButton recipe={recipe} />}
								<RecipeTools recipe={recipe} onEdit={() => setEditing(true)} />
							</>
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
					<Suspense fallback={<EditorPending />}>
						<RecipeEditor
							key={recipe.id}
							recipe={recipe}
							onDone={(recipeId) => {
								// Moving to the copy must not leave the editor open there.
								setEditing(false)

								// An edit the address asked for leaves that entry, so going
								// back or reloading does not open the editor again; a
								// published recipe goes back to its readable page.
								return recipeId !== recipe.id || editRequested
									? navigate({
											to: '/recipes/$recipeId',
											params: { recipeId },
											replace: editRequested,
										})
									: undefined
							}}
						/>
					</Suspense>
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
			status={{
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
	const editShared = useEditShared({ recipeId: recipe.id, onEdit })
	const isGuest = authClient.useSession().data?.user.isAnonymous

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
								onSelect: editShared,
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
									onSelect: () =>
										void import('@/components/recipe-transfer').then(
											({ exportRecipe }) => exportRecipe(recipe),
											() => toast.error("couldn't export that — try again"),
										),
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
			{/* It goes out under the cook's name, which a guest has yet to give. */}
			{isGuest ? (
				<SignInDialog open={sharing} onOpenChange={setSharing} />
			) : recipe.owned && recipe.finalizedAt ? (
				<RecipeSharing
					recipe={recipe}
					open={sharing}
					onOpenChange={setSharing}
				/>
			) : null}
		</>
	)
}
