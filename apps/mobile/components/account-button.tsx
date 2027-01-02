import { Link } from 'expo-router'
import { UserCircleIcon } from 'phosphor-react-native'
import { Pressable } from 'react-native'

import { color } from '~/lib/theme'

// The way to settings, from the corner of a page. Never the cook's own picture,
// whose colors may clash with the blue; settings has that.
export const AccountButton = ({
	tint = color.frameInk,
	className = 'mr-4',
}: {
	tint?: string
	className?: string
}) => (
	<Link href="/settings" asChild>
		<Pressable
			accessibilityRole="link"
			accessibilityLabel="settings"
			className={`size-11 items-center justify-center active:opacity-60 ${className}`}
		>
			<UserCircleIcon size={34} weight="fill" color={tint} />
		</Pressable>
	</Link>
)
