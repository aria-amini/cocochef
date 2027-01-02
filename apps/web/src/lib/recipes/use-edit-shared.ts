import { useNavigate } from '@tanstack/react-router'

// Editing a recipe someone else wrote. Nothing is copied yet: the editor
// opens on it, and only saving a change makes the cook's own copy, which then
// takes the shared one's place on their shelf. Opened here when `onEdit` is
// given, otherwise on the recipe's own page.
export function useEditShared({
	recipeId,
	onEdit,
}: {
	recipeId: string
	onEdit?: (() => void) | undefined
}) {
	const navigate = useNavigate()

	return () => {
		if (onEdit) onEdit()
		else
			void navigate({
				to: '/recipes/$recipeId',
				params: { recipeId },
				state: { editing: true },
			})
	}
}
