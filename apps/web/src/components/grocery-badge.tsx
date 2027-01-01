import {
	groceryCountKey,
	readAdded,
	subscribeAdded,
} from '@cocochef/shared/groceries/added'
import type { Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useSyncExternalStore } from 'react'

import { authClient } from '@/lib/auth/client'
import { countWaitingGroceries } from '@/lib/groceries/server'
import { cn } from '@/lib/utils/ui'

// Kept per account, so signing in or out never shows another's count. Asked
// only once the session says who it is: signed out, there is no list.
const useWaiting = () => {
	const userId = authClient.useSession().data?.user.id

	return useQuery({
		queryKey: [...groceryCountKey, userId],
		queryFn: () => countWaitingGroceries(),
		enabled: !!userId,
		staleTime: 30_000,
	}).data
}

const badgeClassName =
	'min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-bold tabular-nums'

const shownCount = (waiting: number) => (waiting > 99 ? '99+' : waiting)

// A number beside the words that lead to the list, with words of its own for a
// screen reader.
export const CountBubble = ({ count }: { count: number }) => (
	<>
		<span aria-hidden className={cn(badgeClassName, 'bg-card text-foreground')}>
			{shownCount(count)}
		</span>
		<span className="sr-only">({count} to buy)</span>
	</>
)

// How much there is to buy, to follow the tab's name: a number to see beside it,
// unless the tab's icon has it, and words for a screen reader.
export function GroceryCount({ onIcon = false }: { onIcon?: boolean }) {
	const waiting = useWaiting()

	if (!waiting) return null

	return onIcon ? (
		<span className="sr-only">({waiting} to buy)</span>
	) : (
		<CountBubble count={waiting} />
	)
}

// The groceries tab's cart, with how much there is to buy on its corner. It tips,
// and "+4" shows there instead, when foods were just added. The toast says it in
// words.
export function GroceryTabIcon({
	icon: TabIcon,
	size,
	weight,
}: {
	icon: Icon
	size: number
	weight: 'fill' | 'regular'
}) {
	const reduceMotion = useReducedMotion()
	const waiting = useWaiting()

	const now = useSyncExternalStore(subscribeAdded, readAdded, () => undefined)

	return (
		<span className="relative inline-grid place-items-center">
			<motion.span
				key={now?.at ?? 'still'}
				className="inline-grid"
				animate={
					now && !reduceMotion
						? { rotate: [0, -16, 8, 0], y: [0, -3, 0, 0] }
						: {}
				}
				transition={{ duration: 0.6, ease: 'easeOut' }}
			>
				<TabIcon size={size} weight={weight} aria-hidden />
			</motion.span>
			{waiting && !now ? (
				<span
					aria-hidden
					className={cn(
						badgeClassName,
						'bg-secondary text-secondary-foreground absolute -top-2 left-3.5',
					)}
				>
					{shownCount(waiting)}
				</span>
			) : null}
			<AnimatePresence>
				{now ? (
					<motion.span
						key={now.at}
						aria-hidden
						initial={reduceMotion ? false : { opacity: 0, y: 4, scale: 0.6 }}
						animate={{ opacity: 1, y: 0, scale: 1 }}
						exit={{ opacity: 0 }}
						transition={{ duration: reduceMotion ? 0 : 0.25, ease: 'easeOut' }}
						className="bg-kitchen-yolk ring-background absolute -top-2 -right-4 rounded-full px-1.5 text-xs leading-4 font-bold tabular-nums ring-2"
					>
						+{now.count}
					</motion.span>
				) : null}
			</AnimatePresence>
		</span>
	)
}
