import * as Haptics from 'expo-haptics'
import { BookmarkSimpleIcon } from 'phosphor-react-native'
import { Pressable } from 'react-native'

import { color } from '~/lib/theme'

// The bookmark on a recipe's corner: filled once it's on the shelf.
export function SaveChip({
	title,
	saved,
	busy = false,
	onPress,
}: {
	title: string
	saved: boolean
	busy?: boolean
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
			className="bg-card/90 border-border absolute top-1.5 right-1.5 size-9 items-center justify-center rounded-md border active:opacity-60"
		>
			<BookmarkSimpleIcon
				size={18}
				weight={saved ? 'fill' : 'bold'}
				color={saved ? color.eggplant : color.ink}
			/>
		</Pressable>
	)
}
