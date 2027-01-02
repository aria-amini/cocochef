import { TrashIcon, XIcon } from '@phosphor-icons/react'
import { motion } from 'framer-motion'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { swipedAway } from '@/lib/swipe'
import { cn } from '@/lib/utils/ui'

// What a row holds, swiped left to take it away. Its list item is `relative
// overflow-hidden`.
export function SwipeAway({
	label,
	onAway,
	disabled = false,
	className,
	children,
}: {
	// What letting go does, said under the row as it slides.
	label: string
	onAway: () => void
	disabled?: boolean
	className?: string
	children: React.ReactNode
}) {
	const [swiping, setSwiping] = useState(false)
	// A swipe can end in a click on the row it started on, which would tick or
	// open it too.
	const swiped = useRef(false)

	return (
		<>
			{swiping ? (
				<span
					aria-hidden
					className="bg-kitchen-tomato text-background absolute inset-0 flex items-center justify-end gap-2 pr-5 text-sm font-bold"
				>
					<TrashIcon size={18} weight="bold" />
					{label}
				</span>
			) : null}
			<motion.div
				drag={disabled ? false : 'x'}
				dragDirectionLock
				dragConstraints={{ left: 0, right: 0 }}
				dragElastic={{ left: 0.8, right: 0 }}
				dragSnapToOrigin
				// A finger's swipe ends in no click, so the next touch starts over, or
				// its tap would be lost.
				onPointerDownCapture={() => {
					swiped.current = false
				}}
				onDragStart={() => {
					swiped.current = true
					setSwiping(true)
				}}
				onDragEnd={(_, info) => {
					setSwiping(false)

					if (swipedAway(info)) onAway()
				}}
				onClickCapture={(event) => {
					if (!swiped.current) return

					swiped.current = false
					event.preventDefault()
					event.stopPropagation()
				}}
				// Up and down still scrolls the page.
				className={cn('relative touch-pan-y', className)}
			>
				{children}
			</motion.div>
		</>
	)
}

// The same for a mouse or trackpad, which has no swipe: at a row's end, or
// smaller in a picture's corner. On a phone only its screen reader has it, or a
// keyboard that reaches it.
export function AwayButton({
	label,
	onAway,
	size = 'icon',
	className,
}: {
	label: string
	onAway: () => void
	size?: 'icon' | 'icon-sm'
	className?: string
}) {
	return (
		<Button
			variant="ghost"
			size={size}
			className={cn('pointer-coarse:not-focus-visible:sr-only', className)}
			aria-label={label}
			onClick={onAway}
		>
			<XIcon weight="bold" aria-hidden />
		</Button>
	)
}
