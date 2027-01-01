import { foodOf } from '@cocochef/shared/pantry/foods'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { progressWords, type Next } from '@cocochef/shared/recipes/use-next'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	CookingPotIcon,
	PlusIcon,
	ShoppingCartIcon,
	StopIcon,
} from 'phosphor-react-native'
import { Pressable, View } from 'react-native'
import Animated, {
	FadeInDown,
	FadeOutDown,
	ReduceMotion,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { twMerge } from 'tailwind-merge'

import { ProgressPips } from '~/components/progress-pips'
import { Sheet } from '~/components/sheet'
import { Sprite } from '~/components/sprite'
import { ListStepper } from '~/components/stepper'
import { Button, Text } from '~/components/ui'
import { color } from '~/lib/theme'

// What's next for a recipe, as on the website: to list its food, then to cook it,
// which is there from the start for a cook who needn't shop.
export function NextForRecipe({
	next,
	finishing,
}: {
	next: Next
	// Being said to be cooked.
	finishing: boolean
}) {
	const { now, missing, sheet, start } = next

	if (!now) return null

	if (now.at === 'cooking') return <Underway now={now} disabled={finishing} />

	if (now.at === 'ready')
		return (
			<Button big icon={CookingPotIcon} onPress={start}>
				start cooking
			</Button>
		)

	return (
		<View className="gap-1">
			{now.at === 'shopping' ? (
				<Underway now={now} />
			) : (
				<Button big icon={ShoppingCartIcon} onPress={sheet.openSheet}>
					{`add ${missing} to groceries`}
				</Button>
			)}
			{/* Food said to be out since the shop began, which the list hasn't got. */}
			{now.at === 'shopping' && missing ? (
				<TextButton onPress={sheet.openSheet}>
					{`add ${missing} more to groceries`}
				</TextButton>
			) : (
				<TextButton lead="or " onPress={start}>
					start cooking
				</TextButton>
			)}
			{sheet.open ? <LookOver sheet={sheet} /> : null}
		</View>
	)
}

// The same, in reach at the bottom of the screen once it's scrolled away.
export function NextBar({
	next,
	finishing,
}: {
	next: Next
	finishing: boolean
}) {
	const { bottom } = useSafeAreaInsets()
	const { now, missing, sheet, start } = next

	if (!now) return null

	return (
		<Animated.View
			entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)}
			exiting={FadeOutDown.duration(150).reduceMotion(ReduceMotion.System)}
			className="absolute inset-x-3"
			style={{ bottom: Math.max(bottom, 12) }}
		>
			<View className="border-foreground/30 bg-card rounded-xl border p-3 shadow-md">
				{now.at === 'cooking' || now.at === 'shopping' ? (
					<Underway
						now={now}
						disabled={finishing}
						{...(now.at === 'shopping' ? { note: 'in your dinners' } : {})}
					/>
				) : (
					<View className="flex-row items-center gap-2.5 pl-1">
						<View className="flex-1">
							<Text className="font-semibold">
								{now.at === 'ready' ? 'ready to cook' : `${missing} to buy`}
							</Text>
							{now.at === 'ready' ? (
								<Text className="text-muted-foreground text-sm">
									you have it all
								</Text>
							) : sheet.ready ? (
								<Text className="text-muted-foreground text-sm">
									you have {sheet.ready.home} of {sheet.ready.total}
								</Text>
							) : null}
						</View>
						<Button onPress={now.at === 'ready' ? start : sheet.openSheet}>
							{now.at === 'ready' ? 'start cooking' : 'add to groceries'}
						</Button>
					</View>
				)}
			</View>
		</Animated.View>
	)
}

const TextButton = ({
	lead,
	children,
	onPress,
}: {
	// A word before it that isn't the button's.
	lead?: string
	children: string
	onPress: () => void
}) => (
	<Pressable
		accessibilityRole="button"
		onPress={onPress}
		className="min-h-11 items-center justify-center active:opacity-60"
	>
		<Text className="text-muted-foreground">
			{lead}
			<Text className="font-semibold underline">{children}</Text>
		</Text>
	</Pressable>
)

// A shop or a cook underway: how far along it is, and the way to stop.
function Underway({
	now,
	note,
	disabled = false,
}: {
	now: Extract<NonNullable<Next['now']>, { stop: () => void }>
	note?: string
	disabled?: boolean
}) {
	const Mark = now.at === 'cooking' ? CookingPotIcon : ShoppingCartIcon

	return (
		<View className="gap-3">
			<View className="flex-row items-center gap-2.5">
				<View className="bg-kitchen-yolk size-9 items-center justify-center rounded-full">
					<Mark size={20} weight="fill" color={color.ink} />
				</View>
				<View className="flex-1">
					<Text className="font-semibold">{progressWords(now)}</Text>
					{note ? (
						<Text className="text-muted-foreground text-sm">{note}</Text>
					) : null}
				</View>
				<Button
					danger
					quiet
					icon={StopIcon}
					label={`stop ${now.at}`}
					disabled={disabled}
					onPress={now.stop}
				>
					stop
				</Button>
			</View>
			{now.all ? <ProgressPips done={now.done} all={now.all} /> : null}
		</View>
	)
}

// Short, as a shop's shelf has it: "shrimp", not how it's peeled.
const nameOf = (row: RecipeShop['rows'][number]) =>
	foodOf(row.line)?.name ?? row.name

// The foods about to go on the list: how much of each, any to leave off, and
// any thought to be home that isn't.
function LookOver({ sheet }: { sheet: Next['sheet'] }) {
	const adding = sheet.buying.length

	return (
		<Sheet
			title="add to groceries"
			onClose={sheet.close}
			foot={
				<Button
					{...(adding || !sheet.changed ? { icon: ShoppingCartIcon } : {})}
					// With all of them left off, that's kept too.
					disabled={!adding && !sheet.changed}
					onPress={() => void sheet.save()}
				>
					{adding || !sheet.changed
						? `add ${adding} ${adding === 1 ? 'food' : 'foods'}`
						: 'save'}
				</Button>
			}
		>
			<View>
				{sheet.toBuy.map((row, index) => {
					const off = sheet.none(row)

					return (
						<View
							key={row.line}
							className={twMerge(
								'border-border min-h-14 flex-row items-center gap-3 py-1.5',
								index > 0 && 'border-t',
							)}
						>
							<View className={off ? 'opacity-45' : ''}>
								<Sprite look={ingredientItemLook(row.line)} size={36} />
							</View>
							<Text
								numberOfLines={2}
								className={twMerge(
									'flex-1',
									off && 'text-muted-foreground line-through',
								)}
							>
								{nameOf(row)}
							</Text>
							{off ? (
								<Button
									quiet
									small
									icon={PlusIcon}
									label={`add ${nameOf(row)}`}
									onPress={() => sheet.step(row, 1)}
								>
									add
								</Button>
							) : (
								<ListStepper
									name={nameOf(row)}
									text={sheet.amount(row)}
									onStep={(by) => sheet.step(row, by)}
									onTakeOff={() => sheet.step(row, -1)}
								/>
							)}
						</View>
					)
				})}
			</View>
			{sheet.inPantry.length ? (
				<View className="gap-3">
					<Text accessibilityRole="header" className="font-bold">
						{sheet.inPantry.some((row) => row.assumed)
							? 'you probably have these. out of any?'
							: 'you have these. out of any?'}
					</Text>
					<View className="flex-row flex-wrap gap-2">
						{sheet.inPantry.map((row) => (
							<Pressable
								key={row.line}
								accessibilityRole="button"
								accessibilityLabel={`out of ${nameOf(row)}, add it`}
								onPress={() => sheet.ranOut(row)}
								className="border-foreground/30 min-h-11 max-w-full flex-row items-center gap-1.5 rounded-full border border-dashed px-3.5 active:opacity-60"
							>
								<Text
									numberOfLines={1}
									className="text-muted-foreground shrink text-sm font-semibold"
								>
									{nameOf(row)}
								</Text>
								<PlusIcon size={12} weight="bold" color={color.muted} />
							</Pressable>
						))}
					</View>
				</View>
			) : null}
		</Sheet>
	)
}
