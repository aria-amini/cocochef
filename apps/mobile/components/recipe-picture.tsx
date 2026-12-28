import { recipeIcon } from '@cocochef/shared/recipes/recipe-icon'
import { tileColorFor, tileColors } from '@cocochef/shared/recipes/tile-color'
import { Image } from 'expo-image'
import { useState } from 'react'
import { View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { photoUrl } from '~/lib/server'
import { color } from '~/lib/theme'

// A recipe's photo, or an icon for its name on a tile of its color. Its size
// is its caller's.
export function RecipePicture({
	id,
	title,
	imageUrl,
	glyph = 40,
	className,
}: {
	// What its color is picked by; one not in cocochef yet has none.
	id?: string | undefined
	title: string
	imageUrl: string | null | undefined
	glyph?: number
	className?: string
}) {
	const [broken, setBroken] = useState<string>()
	const Glyph = recipeIcon(title)
	const shown = imageUrl && imageUrl !== broken

	return (
		<View
			className={twMerge(
				'border-border items-center justify-center overflow-hidden rounded-xl border',
				shown
					? 'bg-secondary'
					: id
						? tileColors[tileColorFor(id)]
						: 'bg-kitchen-yolk',
				className,
			)}
		>
			{shown ? (
				<Image
					source={photoUrl(imageUrl, 400)}
					style={{ width: '100%', height: '100%' }}
					contentFit="cover"
					transition={150}
					recyclingKey={imageUrl}
					onError={() => setBroken(imageUrl)}
					accessible={false}
				/>
			) : (
				<Glyph size={glyph} weight="duotone" color={color.ink} />
			)}
		</View>
	)
}
