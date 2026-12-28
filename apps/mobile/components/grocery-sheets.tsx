import { shoppingUnitsFor } from '@cocochef/shared/groceries/amounts'
import { groceryTextMax } from '@cocochef/shared/groceries/model'
import type { GroceryItem } from '@cocochef/shared/groceries/use-grocery-list'
import { useGroceryShare } from '@cocochef/shared/groceries/use-grocery-share'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { useRouter } from 'expo-router'
import { TrashIcon } from 'phosphor-react-native'
import { useState } from 'react'
import { Share, View } from 'react-native'

import { AmountBar } from '~/components/amount-bar'
import { BrandField } from '~/components/brand-field'
import { Sheet } from '~/components/sheet'
import { Sprite } from '~/components/sprite'
import { Broken, Button, Field, Loading, Text } from '~/components/ui'
import { serverUrl } from '~/lib/server'

// One item up close: its name, brand and amount, and the recipes it is for.
// Changes are kept as it closes.
export function GroceryDetails({
	item,
	onRename,
	onBrand,
	onRemove,
	onClose,
}: {
	item: GroceryItem
	onRename: (text: string) => void
	onBrand: (brand: string | null) => void
	onRemove: () => void
	onClose: () => void
}) {
	const router = useRouter()
	// Until it's typed over, the name is the list's own, which may change.
	const [typed, setText] = useState<string>()
	const text = typed ?? item.text

	function finish() {
		const name = text.trim()

		if (name && name !== item.text) onRename(name)
		onClose()
	}

	return (
		<Sheet
			title="change item"
			onClose={finish}
			foot={
				<View className="flex-row justify-between gap-3">
					<Button danger icon={TrashIcon} onPress={onRemove}>
						delete
					</Button>
					<Button onPress={finish}>done</Button>
				</View>
			}
		>
			{item.recipes.length ? (
				<Text className="text-muted-foreground text-sm font-semibold">
					for{' '}
					{item.recipes.map((recipe, index) => (
						<Text
							key={recipe.id}
							accessibilityRole="link"
							className="text-muted-foreground text-sm font-semibold underline"
							onPress={() => {
								finish()
								router.push({
									pathname: '/recipe/[id]',
									params: { id: recipe.id },
								})
							}}
						>
							{index ? ', ' : ''}
							{recipe.title}
						</Text>
					))}
				</Text>
			) : null}
			<View className="flex-row items-center gap-3">
				<Sprite look={text.trim() ? ingredientItemLook(text) : undefined} />
				<Field
					accessibilityLabel="item"
					value={text}
					onChangeText={setText}
					onSubmitEditing={finish}
					maxLength={groceryTextMax}
					autoCapitalize="none"
					returnKeyType="done"
					className="flex-1"
				/>
			</View>
			<View className="-mx-5">
				<AmountBar
					line={text}
					onChange={(next) => {
						if (next.length <= groceryTextMax) setText(next)
					}}
					units={shoppingUnitsFor(text)}
				/>
			</View>
			<BrandField food={text} brand={item.brand} onBrand={onBrand} />
		</Sheet>
	)
}

const openedFormat = new Intl.DateTimeFormat('en', {
	month: 'short',
	day: 'numeric',
	hour: 'numeric',
	minute: '2-digit',
})

// Sending the list to someone: one read-only link, through iOS's own share
// sheet. Stopping kills it for good.
export function GrocerySharing({ onClose }: { onClose: () => void }) {
	const { share, start, stop } = useGroceryShare()
	const error = start.error ?? stop.error

	return (
		<Sheet title="share list" onClose={onClose}>
			<Text className="text-muted-foreground text-sm">
				anyone with the link can see what&apos;s on your list and what&apos;s in
				your cart. they can&apos;t change it, and they don&apos;t see which
				recipes it&apos;s for.
			</Text>
			{share.isPending ? (
				<Loading />
			) : share.isError ? (
				<Broken error={share.error} retry={() => void share.refetch()} />
			) : share.data ? (
				<>
					<Text className="text-sm">
						{share.data.lastOpenedAt
							? `last opened ${openedFormat.format(share.data.lastOpenedAt)}`
							: 'not opened yet'}
					</Text>
					<Button
						onPress={() =>
							void Share.share({ url: `${serverUrl}${share.data?.path}` })
						}
					>
						send link
					</Button>
					<Button quiet busy={stop.isPending} onPress={() => stop.mutate()}>
						stop sharing
					</Button>
				</>
			) : (
				<>
					<Text className="text-sm">
						your list isn&apos;t shared. sharing makes a new link; one you
						stopped never works again.
					</Text>
					<Button busy={start.isPending} onPress={() => start.mutate()}>
						share list
					</Button>
				</>
			)}
			{error ? (
				<Text accessibilityRole="alert" className="text-sm font-semibold">
					{error.message}
				</Text>
			) : null}
		</Sheet>
	)
}
