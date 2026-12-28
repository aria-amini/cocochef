import {
	isTintedSprite,
	type SpriteLook,
} from '@cocochef/shared/pantry/tinted-sprites'
import { Image } from 'expo-image'
import { StyleSheet, View } from 'react-native'

import { serverUrl } from '~/lib/server'

// A food's pixel picture. A recolourable one is its fill, painted, with the
// outline drawn over it, as on the web (apps/web/src/components/pantry-sprite.tsx).
export function Sprite({
	look,
	size = 28,
}: {
	look: SpriteLook | undefined
	size?: number
}) {
	const box = { width: size, height: size }

	if (!look) return <View style={box} />

	const folder = `${serverUrl}/sprites/pantry`

	if (!look.tint || !isTintedSprite(look.key))
		return (
			<Image
				source={`${folder}/${look.key}.png`}
				style={box}
				contentFit="contain"
				accessible={false}
			/>
		)

	return (
		<View style={box}>
			<Image
				source={`${folder}/tint/${look.key}.fill.png`}
				tintColor={look.tint}
				style={StyleSheet.absoluteFill}
				contentFit="fill"
				accessible={false}
			/>
			<Image
				source={`${folder}/tint/${look.key}.png`}
				style={StyleSheet.absoluteFill}
				contentFit="contain"
				accessible={false}
			/>
		</View>
	)
}
