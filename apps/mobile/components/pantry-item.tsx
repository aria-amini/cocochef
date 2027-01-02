import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import {
	packsOf,
	useSettledCount,
	type Kitchen,
	type PantryItem,
} from '@cocochef/shared/pantry/use-kitchen'
import { datesOf, getsMore } from '@cocochef/shared/pantry/words'
import { withAmountSaid } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	MagnifyingGlassIcon,
	MinusIcon,
	PlusIcon,
	ShoppingCartIcon,
	SnowflakeIcon,
	TrashIcon,
} from 'phosphor-react-native'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { BrandField } from '~/components/brand-field'
import { FoodPicture } from '~/components/food-picture'
import { openSearch } from '~/components/search-box'
import { Sheet } from '~/components/sheet'
import { ListStepper } from '~/components/stepper'
import { Button, IconButton, Text } from '~/components/ui'
import { color } from '~/lib/theme'

export const PantryPicture = ({
	item,
	size,
}: {
	item: PantryItem
	size?: number
}) => (
	<FoodPicture
		food={item.name}
		brand={item.brand}
		look={resolveSpriteLook(item.name, item.spriteKey, item.category)}
		{...(size ? { size } : {})}
	/>
)

// A kept food up close: its brand, whether to get more, how much is left,
// and how long it has.
export function PantryDetails({
	item,
	kitchen,
	onClose,
}: {
	item: PantryItem
	kitchen: Kitchen
	onClose: () => void
}) {
	const busy = kitchen.changing || kitchen.isListing(item)
	const { counted, packs } = packsOf(item)

	return (
		<Sheet
			title={item.name}
			onClose={onClose}
			foot={
				<View className="flex-row justify-between gap-3">
					<Button
						danger
						icon={TrashIcon}
						onPress={() => {
							onClose()
							kitchen.remove(item)
						}}
					>
						delete
					</Button>
					<Button onPress={onClose}>done</Button>
				</View>
			}
		>
			<View className="items-center">
				<PantryPicture item={item} size={56} />
			</View>
			<BrandField
				food={item.name}
				brand={item.brand}
				onBrand={(brand) => kitchen.setBrand(item, brand)}
			/>
			<Need item={item} kitchen={kitchen} busy={busy}>
				{counted && !getsMore(item) ? (
					<Counter
						key={item.quantity ?? 'none'}
						count={item.quantity}
						onCount={(count) => kitchen.setCount(item, count)}
					/>
				) : null}
			</Need>
			<View className="flex-row flex-wrap gap-2">
				{(packs.length ? packs : [undefined]).map((pack) => (
					<Button
						key={pack ?? 'more'}
						quiet
						icon={PlusIcon}
						disabled={busy}
						onPress={() => kitchen.restock(item, pack)}
					>
						{pack ? `bought ${pack}` : 'bought more'}
					</Button>
				))}
				{/* Food bought frozen lives in the freezer already. */}
				{item.frozenAt || item.category !== 'frozen' ? (
					<Button
						quiet
						icon={SnowflakeIcon}
						disabled={busy}
						onPress={() => kitchen.freeze(item, !item.frozenAt)}
					>
						{item.frozenAt ? 'take out' : 'freeze it'}
					</Button>
				) : null}
				<Button
					quiet
					icon={MagnifyingGlassIcon}
					onPress={() => {
						onClose()
						openSearch({ words: item.name, filters: { picks: {} } })
					}}
				>
					dinners with it
				</Button>
			</View>
			<View className="border-border gap-1.5 border-t pt-3">
				{[
					{ label: 'category', value: pantryCategoryLabels[item.category] },
					...datesOf(item),
				].map(({ label, value }) => (
					<View key={label} className="flex-row justify-between">
						<Text className="text-muted-foreground text-sm">{label}</Text>
						<Text className="text-sm font-semibold">{value}</Text>
					</View>
				))}
			</View>
		</Sheet>
	)
}

const levels = [
	{ level: 'plenty', label: 'have it', tone: 'bg-kitchen-basil/20' },
	{ level: 'low', label: 'low', tone: 'bg-kitchen-yolk/30' },
	{ level: 'out', label: 'out', tone: 'bg-kitchen-tomato/15' },
] as const

// Whether it's here, and one button to buy it. How much to buy is asked only once
// it's on the list.
function Need({
	item,
	kitchen,
	busy,
	children,
}: {
	item: PantryItem
	kitchen: Kitchen
	busy: boolean
	// What else says how much is left: a count.
	children?: ReactNode
}) {
	const { name } = item
	const line = kitchen.lineOf(item)

	return (
		<View className="gap-3">
			<View
				accessibilityLabel="how much is left?"
				className="border-input flex-row overflow-hidden rounded-md border"
			>
				{levels.map(({ level, label, tone }, index) => {
					const on = item.level === level

					return (
						<Pressable
							key={level}
							accessibilityRole="button"
							accessibilityState={{ selected: on, disabled: busy }}
							disabled={busy}
							onPress={() => {
								if (!on) kitchen.setLevel(item, level)
							}}
							className={twMerge(
								'border-input min-h-12 flex-1 items-center justify-center active:opacity-60',
								index > 0 && 'border-l',
								on && tone,
							)}
						>
							<Text className="text-sm font-semibold">{label}</Text>
						</Pressable>
					)
				})}
			</View>
			{children}
			{line ? (
				<View className="min-h-11 flex-row items-center gap-2">
					<ShoppingCartIcon size={16} weight="bold" color={color.muted} />
					<Text className="text-muted-foreground flex-1 text-sm font-semibold">
						on your list
					</Text>
					<ListStepper
						name={name}
						text={line.text}
						disabled={busy}
						onStep={(by) => kitchen.step(line, by)}
						onTakeOff={() => kitchen.unlist(line)}
					/>
				</View>
			) : (
				<Button
					icon={ShoppingCartIcon}
					disabled={busy}
					onPress={() => kitchen.list(item, withAmountSaid(name))}
				>
					add to list
				</Button>
			)}
		</View>
	)
}

function Counter({
	count,
	onCount,
}: {
	count: number | null
	onCount: (count: number) => void
}) {
	const { shown, step, none, most } = useSettledCount(count, onCount)

	const button = 'border-border bg-background rounded-md border'

	return (
		<View className="items-center gap-2">
			<View className="flex-row items-center gap-3">
				<View className={button}>
					<IconButton
						icon={MinusIcon}
						size={16}
						label="one fewer"
						disabled={none}
						onPress={() => step(-1)}
					/>
				</View>
				<Text
					accessibilityLabel={`count ${shown ?? 'not kept'}`}
					accessibilityLiveRegion="polite"
					className="min-w-16 text-center text-2xl font-bold tabular-nums"
				>
					{shown === null ? '' : `× ${shown}`}
				</Text>
				<View className={button}>
					<IconButton
						icon={PlusIcon}
						size={16}
						label="one more"
						disabled={most}
						onPress={() => step(1)}
					/>
				</View>
			</View>
			{shown === null ? (
				<Text className="text-muted-foreground text-xs font-semibold">
					count them, if you like
				</Text>
			) : null}
		</View>
	)
}
