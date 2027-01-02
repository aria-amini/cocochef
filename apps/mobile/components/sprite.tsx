import type { SpriteLook } from '@cocochef/shared/pantry/tinted-sprites'
import { Image } from 'expo-image'
import { BowlFoodIcon } from 'phosphor-react-native'
import { useState } from 'react'
import { View } from 'react-native'

import { photoUrl } from '~/lib/server'
import { color } from '~/lib/theme'

// The picture for a food: its photo, or a plain bowl where there is none, or
// none that loads, as on the web (apps/web/src/components/pantry-sprite.tsx).
export function Sprite({
	look,
	size = 28,
}: {
	look: SpriteLook | undefined
	size?: number
}) {
	const [missing, setMissing] = useState<string>()

	const box = { width: size, height: size }

	if (!look) return <View style={box} />

	const { photo } = look

	if (photo && photo !== missing)
		return (
			<Image
				source={photoUrl(photo, 400)}
				style={box}
				contentFit="contain"
				onError={() => setMissing(photo)}
				accessible={false}
			/>
		)

	return (
		<View
			style={box}
			className="bg-secondary items-center justify-center rounded-full"
		>
			<BowlFoodIcon weight="fill" size={size * 0.6} color={color.eggplant} />
		</View>
	)
}
