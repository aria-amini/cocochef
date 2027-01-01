import * as Haptics from 'expo-haptics'
import { BookmarkSimpleIcon } from 'phosphor-react-native'
import { Pressable } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { color } from '~/lib/theme'

// The bookmark on a recipe's corner, or beside its name: filled once it's on the
// shelf.
export function SaveChip({
	title,
	saved,
	busy = false,
	beside = false,
	onPress,
}: {
	title: string
	saved: boolean
	busy?: boolean
	// Across from the recipe's name, not on its picture.
	beside?: boolean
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
				'border-border items-center justify-center rounded-md border active:opacity-60',
				beside ? 'size-11' : 'bg-card/90 absolute top-1.5 right-1.5 size-9',
			)}
		>
			<BookmarkSimpleIcon
				size={beside ? 20 : 18}
				weight={saved ? 'fill' : 'bold'}
				color={saved ? color.eggplant : color.ink}
			/>
		</Pressable>
	)
}
