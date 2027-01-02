import * as Haptics from 'expo-haptics'
import { BookmarkSimpleIcon } from 'phosphor-react-native'
import { Pressable } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { color } from '~/lib/theme'

// The bookmark on a recipe's corner, raised off it, or in the bar over its page:
// filled once it's on the shelf.
export function SaveChip({
	title,
	saved,
	busy = false,
	bare = false,
	onPress,
}: {
	title: string
	saved: boolean
	busy?: boolean
	// In a bar with other marks, not on a picture.
	bare?: boolean
	onPress: () => void
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={
				saved ? `take ${title} off your recipes` : `save ${title}`
			}
			accessibilityState={{ selected: saved, busy }}
			disabled={busy}
			hitSlop={8}
			onPress={() => {
				void Haptics.selectionAsync()
				onPress()
			}}
			className={twMerge(
				'items-center justify-center rounded-full active:opacity-60',
				bare
					? 'size-11'
					: 'bg-card border-border absolute -top-2 -left-2 size-8 border shadow-md',
				!bare && saved && 'border-kitchen-eggplant/40',
			)}
		>
			<BookmarkSimpleIcon
				size={bare ? 20 : 16}
				weight={saved ? 'fill' : 'bold'}
				color={saved ? color.eggplant : color.ink}
			/>
		</Pressable>
	)
}
