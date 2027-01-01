import { useCookDone } from '@cocochef/shared/cooking/use-cook-done'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { useNavigation, useRouter } from 'expo-router'
import { Alert } from 'react-native'

import { Button } from '~/components/ui'

// The end of a cook, after its last step. Solid once every step is ticked, and
// asked about before then.
export function DoneCooking({
	recipeId,
	shop,
	left,
	finishing,
	onFinishing,
}: {
	recipeId: string
	shop: RecipeShop
	// How many steps aren't ticked.
	left: number
	finishing: boolean
	onFinishing: (finishing: boolean) => void
}) {
	const router = useRouter()
	const navigation = useNavigation()
	const { settled } = useTicks(recipeId)
	const cook = useCookDone(recipeId, shop)

	async function finish() {
		onFinishing(true)
		await settled()

		// Left meanwhile, the cook stays where they went.
		if ((await cook.cooked()) && navigation.isFocused()) router.dismissTo('/')
		onFinishing(false)
	}

	const ask = () =>
		Alert.alert(
			'done already?',
			`${left} ${left === 1 ? "step isn't" : "steps aren't"} ticked off yet.`,
			[
				{ text: 'not yet', style: 'cancel' },
				{ text: 'done cooking', onPress: () => void finish() },
			],
		)

	return (
		<Button
			quiet={left > 0}
			className="mt-6"
			// What's home says which food it used up.
			disabled={finishing || shop.reading || cook.reading}
			onPress={left ? ask : () => void finish()}
		>
			done cooking
		</Button>
	)
}
