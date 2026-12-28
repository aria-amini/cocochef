import { useLocalSearchParams } from 'expo-router'

import { recipeTitleMax } from '@/lib/recipes/model'
import { RecipeEditor } from '~/components/recipe-editor'

export default function NewRecipe() {
	const { title } = useLocalSearchParams<{ title?: string }>()

	return <RecipeEditor title={title?.slice(0, recipeTitleMax) ?? ''} />
}
