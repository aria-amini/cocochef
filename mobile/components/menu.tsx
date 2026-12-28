import { DotsThreeIcon } from 'phosphor-react-native'
import { ActionSheetIOS } from 'react-native'

import { IconButton } from '~/components/ui'

export type MenuItem = {
	label: string
	onPress: () => void
	// Something that can't be taken back.
	danger?: boolean
}

// iOS's own list of things to do, rising from the bottom.
export function showMenu(items: readonly MenuItem[]) {
	const danger = items.findIndex((item) => item.danger)

	ActionSheetIOS.showActionSheetWithOptions(
		{
			options: [...items.map((item) => item.label), 'cancel'],
			cancelButtonIndex: items.length,
			...(danger < 0 ? {} : { destructiveButtonIndex: danger }),
		},
		(picked) => items[picked]?.onPress(),
	)
}

// Changes folded behind one quiet "⋯", as on the website.
export function Menu({
	label,
	items,
}: {
	label: string
	items: readonly MenuItem[]
}) {
	return (
		<IconButton
			icon={DotsThreeIcon}
			size={24}
			label={label}
			onPress={() => showMenu(items)}
		/>
	)
}
