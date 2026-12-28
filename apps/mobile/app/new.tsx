import { recipeTitleMax } from '@cocochef/shared/recipes/model'
import { useLocalSearchParams } from 'expo-router'

import { RecipeEditor } from '~/components/recipe-editor'

export default function NewRecipe() {
	const { title } = useLocalSearchParams<{ title?: string }>()

	return <RecipeEditor title={title?.slice(0, recipeTitleMax) ?? ''} />
}
