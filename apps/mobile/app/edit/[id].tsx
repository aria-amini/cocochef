import { useQuery } from '@tanstack/react-query'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'

import { getRecipe } from '@/lib/recipes/server'
import { RecipeEditor } from '~/components/recipe-editor'
import { Broken, Button, Loading, Notice } from '~/components/ui'

export default function EditRecipe() {
	const { id } = useLocalSearchParams<{ id: string }>()
	const router = useRouter()

	// Read again each time, not opened from what the phone kept: saving over a
	// newer version with an older one would lose it.
	const recipe = useQuery({
		queryKey: ['editing', id],
		queryFn: () => getRecipe({ data: { id } }),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
		meta: { kept: false },
	})

	if (recipe.data) return <RecipeEditor recipe={recipe.data} />

	return (
		<>
			{/* This header is pale, as the editor's is. */}
			<StatusBar style="dark" />
			<Stack.Screen
				options={{
					headerLeft: () => (
						<Button quiet small onPress={() => router.back()}>
							cancel
						</Button>
					),
				}}
			/>
			{recipe.isPending ? (
				<Loading />
			) : recipe.error ? (
				<Broken error={recipe.error} retry={() => void recipe.refetch()} />
			) : (
				<Notice>you can’t open this recipe. it may be private or gone.</Notice>
			)}
		</>
	)
}
