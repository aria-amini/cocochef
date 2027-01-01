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
export function showMenu(items: readonly MenuItem[], title?: string) {
	const danger = items.findIndex((item) => item.danger)

	ActionSheetIOS.showActionSheetWithOptions(
		{
			options: [...items.map((item) => item.label), 'cancel'],
			cancelButtonIndex: items.length,
			...(title ? { title } : {}),
			...(danger < 0 ? {} : { destructiveButtonIndex: danger }),
		},
		(picked) => items[picked]?.onPress(),
	)
}

// Changes folded behind one quiet "⋯", as on the website.
export function Menu({
	label,
	items,
	tint,
}: {
	label: string
	items: readonly MenuItem[]
	tint?: string
}) {
	return (
		<IconButton
			icon={DotsThreeIcon}
			size={24}
			label={label}
			{...(tint ? { tint } : {})}
			onPress={() => showMenu(items)}
		/>
	)
}
