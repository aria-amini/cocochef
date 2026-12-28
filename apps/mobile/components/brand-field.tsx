import { useBrandDraft } from '@cocochef/shared/pantry/use-brand-draft'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'

import { Chip } from '~/components/chip'
import { Field } from '~/components/ui'

// The brand a cook buys, typed in their own words or picked from those
// offered for the food. Kept as the field is left, or its sheet closes.
// Blank is no brand.
export function BrandField({
	food,
	brand,
	onBrand,
}: {
	// The food it is for, as the pantry or the list names it.
	food: string
	brand: string | null
	onBrand: (brand: string | null) => void
}) {
	const [typing, setTyping] = useState(false)

	const { draft, setDraft, offered, commit } = useBrandDraft(
		food,
		brand,
		onBrand,
	)

	const start = draft.trim().toLowerCase()

	const matching = offered
		.filter((each) => each !== draft)
		// What's already there is one of them, not a search among them.
		.filter((each) => !typing || each.toLowerCase().startsWith(start))
		.slice(0, 8)

	// A sheet swiped away never blurs its field.
	const leave = useRef(() => {})

	useEffect(() => {
		leave.current = commit
	})

	useEffect(() => () => leave.current(), [])

	return (
		<View className="gap-2">
			<Field
				accessibilityLabel="brand"
				placeholder="brand"
				value={draft}
				onChangeText={(text) => {
					setTyping(true)
					setDraft(text)
				}}
				onBlur={() => commit()}
				returnKeyType="done"
				maxLength={60}
				autoCapitalize="none"
				autoCorrect={false}
			/>
			{matching.length ? (
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					keyboardShouldPersistTaps="handled"
					className="-mx-5"
					contentContainerClassName="gap-2 px-5"
				>
					{matching.map((each) => (
						<Chip
							key={each}
							onPress={() => {
								setTyping(false)
								setDraft(each)
								commit(each)
							}}
						>
							{each}
						</Chip>
					))}
				</ScrollView>
			) : null}
		</View>
	)
}
