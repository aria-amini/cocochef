import {
	createFileRoute,
	useNavigate,
	useRouterState,
} from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import * as z from 'zod/mini'

import { BackLink } from '@/components/page'
import { useRecipeActions } from '@/components/recipe-actions'
import { RecipeEditor } from '@/components/recipe-editor'
import { authClient } from '@/lib/auth/client'
import { ifValid } from '@/lib/utils/search'

const newRecipeSearch = z.object({
	// A name carried over from the shelf search.
	title: ifValid(z.string().check(z.maxLength(2000))),
})

export const Route = createFileRoute('/_app/recipes/new')({
	// The form pins its own save bar to the bottom edge.
	staticData: { tabBar: 'none' },
	validateSearch: newRecipeSearch,
	head: () => ({ meta: [{ title: 'write a recipe · cocochef' }] }),
	component: NewRecipe,
})

// Writing your own starts on a blank page and is saved explicitly.
function NewRecipe() {
	const navigate = useNavigate()
	const { isPending } = authClient.useSession()
	// Only the first answer is waited for: a visitor's session is asked for again
	// whenever they come back to the page, with a recipe half written.
	const [ready, setReady] = useState(!isPending)

	if (!isPending && !ready) setReady(true)

	const { importLink } = useRecipeActions()
	const { title } = Route.useSearch()

	const pasted = useRouterState({
		select: (state) => state.location.state.pasted,
	})

	// Kept here as it leaves the address's state, so going back or reloading doesn't
	// paste it again.
	const [pendingPaste, setPendingPaste] = useState(pasted)

	useEffect(() => {
		if (!pasted) return
		// oxlint-disable-next-line react/set-state-in-effect
		setPendingPaste(pasted)
		void navigate({
			to: '/recipes/new',
			search: (prev) => prev,
			state: {},
			replace: true,
		})
	}, [pasted, navigate])

	return (
		<main className="flex-1">
			<div className="mx-auto flex max-w-2xl flex-col gap-6 p-6 md:p-10">
				<BackLink to="/recipes">recipes</BackLink>
				<h1 className="sr-only">write a recipe</h1>
				{/* Its rows get ids as it's drawn, so the server can't draw it. */}
				{ready ? (
					<RecipeEditor
						onImportLink={importLink}
						defaultTitle={title?.slice(0, 120) ?? ''}
						pasted={pendingPaste}
						// The saved recipe takes the blank one's place in history, so
						// going back leaves it rather than opening the editor again.
						onDone={(recipeId) =>
							navigate({
								to: '/recipes/$recipeId',
								params: { recipeId },
								replace: true,
							})
						}
					/>
				) : null}
			</div>
		</main>
	)
}
