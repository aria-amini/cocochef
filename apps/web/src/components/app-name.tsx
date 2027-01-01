import { ENV } from 'varlock/env'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils/ui'

// The app's name beside Aria's drawing of Minne, whose lines are white: it
// only goes on the blue.
export function AppName({ big = false }: { big?: boolean }) {
	return (
		<span className="flex items-center gap-2">
			<img
				src="/minne.webp"
				alt=""
				className={cn('w-auto shrink-0', big ? 'h-12' : 'h-10 lg:h-11')}
			/>
			{/* A tablet's header has room for the tabs or the word, not both. */}
			<span className={cn(!big && 'md:hidden lg:inline')}>cocochef</span>
			{ENV.RAILWAY_ENVIRONMENT_NAME === 'beta' ? (
				<Badge size="small" tone="beta">
					beta
				</Badge>
			) : null}
		</span>
	)
}
