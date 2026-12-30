import { PlusIcon } from '@phosphor-icons/react'

import { cn } from '@/lib/utils/ui'

const sizes = {
	// On an icon's corner.
	badge: { circle: 'size-3.5', plus: 'size-2.5' },
	// Beside words.
	inline: { circle: 'size-5', plus: 'size-3' },
}

// The plus for food that can go on the grocery list, the same wherever it's
// offered.
export function PlusMark({
	size,
	className,
}: {
	size: keyof typeof sizes
	className?: string
}) {
	return (
		<span
			aria-hidden
			className={cn(
				'bg-muted text-foreground border-foreground/40 grid border shrink-0 place-items-center rounded-full',
				sizes[size].circle,
				className,
			)}
		>
			<PlusIcon weight="bold" className={sizes[size].plus} />
		</span>
	)
}
