import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { useHydrated } from '@tanstack/react-router'
import { useState } from 'react'

import { RecipeGlyph } from '@/components/recipe-glyph'
import { cn } from '@/lib/utils/ui'

// A recipe's picture, or an icon for its name on a yolk tile when it has none.
export function RecipeThumb({
	imageUrl,
	title,
	className,
	glyphSize = 22,
}: {
	imageUrl?: string | null | undefined
	title: string
	className?: string | undefined
	glyphSize?: number
}) {
	const [broken, setBroken] = useState(false)
	const hydrated = useHydrated()

	if (!imageUrl || broken)
		return (
			<span
				aria-hidden
				className={cn(
					'bg-kitchen-yolk border-border grid size-10 shrink-0 place-items-center rounded-md border',
					className,
				)}
			>
				<RecipeGlyph title={title} size={glyphSize} />
			</span>
		)

	// A full-size photo from the recipe's site, drawn small. A list drawn by
	// the server holds its photos' places until the page's code has loaded:
	// coming from other sites, they would take the bandwidth the code needs,
	// and keep taps waiting.
	if (!hydrated)
		return (
			<span
				aria-hidden
				className={cn(
					'bg-muted border-border block size-10 shrink-0 rounded-md border',
					className,
				)}
			/>
		)

	return (
		<img
			src={sizedPhoto(imageUrl, 400)}
			alt=""
			loading="lazy"
			decoding="async"
			referrerPolicy="no-referrer"
			onError={() => setBroken(true)}
			className={cn(
				'border-border size-10 shrink-0 rounded-md border object-cover',
				className,
			)}
		/>
	)
}
