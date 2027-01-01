import { useAvatarUrl } from '@cocochef/shared/use-avatar-url'
import { Link } from 'expo-router'
import { Pressable } from 'react-native'

import { Avatar } from '~/components/avatar'
import { useAccount } from '~/lib/kitchen'

// The way to settings, from the corner of a tab.
export function AccountButton() {
	const user = useAccount().data

	return (
		<Link href="/settings" asChild>
			<Pressable
				accessibilityRole="link"
				accessibilityLabel="settings"
				hitSlop={8}
				className="mr-6 active:opacity-60"
			>
				<Avatar src={useAvatarUrl(user?.image)} size={36} />
			</Pressable>
		</Link>
	)
}
