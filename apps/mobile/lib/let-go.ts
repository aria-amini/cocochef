import { goingWords } from '@cocochef/shared/recipes/use-save'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert } from 'react-native'

import { recipeLinesGoing } from '@/lib/groceries/server'
import { useMounted } from '~/lib/mounted'

// Asks before a recipe leaves the shelf. Its foods still waiting on the list
// can go with it, so that is asked in the same breath.
export function useLetGo() {
	const queries = useQueryClient()
	const mounted = useMounted()

	return useMutation({
		mutationFn: async ({
			recipe,
			shared,
			onConfirm,
		}: {
			recipe: { id: string; title: string }
			// Someone else's, which only comes off this cook's shelf.
			shared: boolean
			onConfirm: (groceries: boolean) => void
		}) => {
			// Without an answer, the list is left alone.
			const listed = await queries
				.fetchQuery({
					queryKey: ['groceries', 'going', recipe.id],
					queryFn: () => recipeLinesGoing({ data: { recipeId: recipe.id } }),
					staleTime: 0,
					retry: false,
				})
				.catch(() => 0)

			// Gone from the recipe before the answer came, they aren't asked.
			if (!mounted()) return

			const { verb, says } = goingWords(shared)

			Alert.alert(`${verb} ${recipe.title || 'this recipe'}?`, says, [
				...(listed
					? [
							{
								text: `${verb}, and take ${listed === 1 ? 'its food' : `its ${listed} foods`} off your list`,
								style: 'destructive' as const,
								onPress: () => onConfirm(true),
							},
						]
					: []),
				{
					text: listed ? `${verb}, but keep the list` : verb,
					style: 'destructive',
					onPress: () => onConfirm(false),
				},
				{ text: 'keep it', style: 'cancel' },
			])
		},
	})
}
