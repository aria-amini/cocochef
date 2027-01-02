import { recipeTitleMax } from '@cocochef/shared/recipes/model'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'

import { RecipeEditor } from '~/components/recipe-editor'
import { forget, handedOver } from '~/lib/pasted'

export default function NewRecipe() {
	const { title } = useLocalSearchParams<{ title?: string }>()
	const [pasted] = useState(handedOver)

	// The next new recipe starts empty.
	useEffect(forget, [])

	return (
		<RecipeEditor
			title={title?.slice(0, recipeTitleMax) ?? ''}
			pasted={pasted}
		/>
	)
}
