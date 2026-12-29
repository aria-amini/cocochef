import { UserIcon } from '@phosphor-icons/react'

import { cn } from '@/lib/utils/ui'

// One avatar everywhere, so the fallback never looks like a different thing
// from place to place: the photo when there is one, otherwise a person
// on yolk.
const sizes = {
	lg: 'size-10 rounded-md',
	profile: 'size-16 rounded-xl',
	xl: 'size-24 rounded-xl',
} as const

export function Avatar({
	src,
	size,
	alt = '',
	className,
}: {
	src?: string | null | undefined
	size: keyof typeof sizes
	alt?: string
	className?: string
}) {
	const box = sizes[size]

	if (src) {
		return (
			<img
				src={src}
				alt={alt}
				className={cn(
					'border-border shrink-0 border object-cover',
					box,
					className,
				)}
			/>
		)
	}

	return (
		<span
			aria-hidden
			className={cn(
				'border-border grid shrink-0 place-items-center border',
				'bg-kitchen-yolk',
				box,
				className,
			)}
		>
			<UserIcon weight="fill" className="size-3/5" />
		</span>
	)
}
