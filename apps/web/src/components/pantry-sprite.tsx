import type { SpriteLook } from '@cocochef/shared/pantry/tinted-sprites'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { BowlFoodIcon } from '@phosphor-icons/react'
import { useState } from 'react'

import { cn } from '@/lib/utils/ui'

// The picture for a food: its photo, or a plain bowl where there is none, or
// none that loads. The size comes from className.
export function PantrySprite({
	look,
	className,
}: {
	look: SpriteLook
	className?: string
}) {
	const [missing, setMissing] = useState<string>()

	if (look.photo && look.photo !== missing)
		return (
			<img
				// One that failed before the page's code ran says so only here.
				ref={(photo) => {
					if (photo?.complete && !photo.naturalWidth) setMissing(look.photo)
				}}
				src={sizedPhoto(look.photo, 400)}
				alt=""
				draggable={false}
				onError={() => setMissing(look.photo)}
				className={cn('object-contain', className)}
			/>
		)

	return (
		<span
			aria-hidden
			className={cn(
				'bg-secondary text-secondary-foreground inline-grid place-items-center rounded-full',
				className,
			)}
		>
			<BowlFoodIcon weight="fill" className="size-3/5" />
		</span>
	)
}
