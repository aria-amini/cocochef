import type { SpriteLook } from '@cocochef/shared/pantry/tinted-sprites'
import { useProductPhoto } from '@cocochef/shared/pantry/use-brands'
import { Image } from 'expo-image'

import { Sprite } from '~/components/sprite'

// A food's picture: the package, when the cook named a brand and a photo of
// it is found, and the food's own sprite otherwise.
export function FoodPicture({
	food,
	brand,
	look,
	size = 28,
}: {
	food: string
	brand: string | null
	look: SpriteLook | undefined
	size?: number
}) {
	const photo = useProductPhoto(food, brand)

	if (!brand || !photo) return <Sprite look={look} size={size} />

	return (
		<Image
			source={photo}
			style={{ width: size, height: size, borderRadius: 6 }}
			contentFit="contain"
			accessible={false}
		/>
	)
}
