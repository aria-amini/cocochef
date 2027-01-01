import { useMake } from '@cocochef/shared/cooking/use-make'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { amountApart, stepShopping } from '@cocochef/shared/groceries/amounts'
import type { Readiness } from '@cocochef/shared/pantry/readiness'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import {
	useReadiness,
	type ReadinessState,
} from '@cocochef/shared/recipes/use-readiness'
import {
	amountShown,
	withAmountSaid,
	type RecipeShop,
} from '@cocochef/shared/recipes/use-recipe-shop'
import { useRouter } from 'expo-router'
import {
	CaretDownIcon,
	CaretRightIcon,
	CheckIcon,
	CookingPotIcon,
	MinusIcon,
	PlusIcon,
	ShoppingCartIcon,
} from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import { Alert, Pressable, View } from 'react-native'
import Animated, {
	FadeIn,
	FadeOut,
	LinearTransition,
	ReduceMotion,
} from 'react-native-reanimated'
import { twMerge } from 'tailwind-merge'

import { Sheet } from '~/components/sheet'
import { Sprite } from '~/components/sprite'
import { Button, IconButton, Text } from '~/components/ui'
import { color } from '~/lib/theme'

type Row = RecipeShop['rows'][number]

const slide = LinearTransition.duration(250).reduceMotion(ReduceMotion.System)

const looks: Record<ReadinessState, string> = {
	add: 'border-border border',
	missing: 'bg-kitchen-yolk border border-transparent',
	listed: 'border-foreground/40 border border-dashed',
	ready: 'border-border border',
}

function StateIcon({ state }: { state: ReadinessState }) {
	if (state === 'ready')
		return <CheckIcon size={14} weight="bold" color={color.basil} />

	if (state === 'listed')
		return <ShoppingCartIcon size={14} weight="bold" color={color.ink} />

	return <PlusIcon size={14} weight="bold" color={color.ink} />
}

// Where a recipe stands, said small on its row.
export const ReadinessMark = ({
	state,
	label,
}: {
	state: ReadinessState
	label: string
}) => (
	<View
		className={twMerge(
			'min-h-7 flex-row items-center gap-1.5 rounded-md px-2',
			looks[state],
		)}
	>
		<StateIcon state={state} />
		<Text className="text-xs font-bold">{label}</Text>
	</View>
)

// Basil for what's home, yolk for what's on the list; the rest is to get.
export function ReadyBar({
	ready,
	className,
}: {
	ready: Readiness
	className?: string
}) {
	const share = (n: number) => `${(n / ready.total) * 100}%` as const

	return (
		<View
			accessible={false}
			className={twMerge(
				'bg-foreground/15 h-1.5 flex-row overflow-hidden rounded-full',
				className,
			)}
		>
			<View className="bg-kitchen-basil" style={{ width: share(ready.home) }} />
			<View
				className="bg-kitchen-yolk"
				style={{ width: share(ready.listed) }}
			/>
		</View>
	)
}

// What's next for a recipe, one thing at a time, as on the website: to pick it, to
// buy what's missing, then to cook it.
export function NextForRecipe({
	recipeId,
	shop,
}: {
	recipeId: string
	shop: RecipeShop
}) {
	const sheet = useReadiness(recipeId, shop)
	const { making, make } = useMake(recipeId, shop)
	const { cooking, reading } = useTicks(recipeId, shop.signedIn)
	const router = useRouter()

	const close = (then?: () => void) => {
		const leave = () => {
			sheet.close()
			then?.()
		}

		if (!sheet.changed) {
			leave()

			return
		}

		Alert.alert(
			'discard your changes?',
			'nothing goes on your list, and your pantry stays as it was.',
			[
				{ text: 'keep editing', style: 'cancel' },
				{ text: 'discard', style: 'destructive', onPress: leave },
			],
		)
	}

	const confirmHome = (row: Row) =>
		Alert.alert(
			`put ${row.name} in your pantry?`,
			"recipes will count it as home until you say you're out.",
			[
				{ text: 'cancel', style: 'cancel' },
				{ text: 'add to pantry', onPress: () => sheet.homeAfterAll(row) },
			],
		)

	if (!sheet.known || reading) return null

	if (cooking)
		return (
			<View className="bg-kitchen-yolk/40 border-kitchen-yolk min-h-14 flex-row items-center gap-2 rounded-md border pr-2 pl-4">
				<CookingPotIcon size={22} weight="fill" color={color.ink} />
				<Text className="flex-1 text-lg font-semibold">cooking</Text>
				<Text
					accessibilityRole="button"
					onPress={() =>
						Alert.alert(
							'stop cooking this?',
							'it comes off home, its groceries off your list, and what you ticked is cleared.',
							[
								{ text: 'keep going', style: 'cancel' },
								{
									text: 'stop',
									style: 'destructive',
									onPress: () => void sheet.stop(),
								},
							],
						)
					}
					className="text-muted-foreground px-3 py-3 text-sm font-semibold"
				>
					stop
				</Text>
			</View>
		)

	const missing = sheet.missing.length
	const start = () => void sheet.start()

	if (!making)
		return (
			<Button
				icon={CookingPotIcon}
				className="min-h-14"
				onPress={() => void make()}
			>
				{missing ? `make this · ${missing} to buy` : 'make this'}
			</Button>
		)

	if (!missing && !shop.waiting)
		return (
			<Button icon={CookingPotIcon} className="min-h-14" onPress={start}>
				start cooking
			</Button>
		)

	return (
		<View className="gap-1">
			<Button
				icon={ShoppingCartIcon}
				className="min-h-14"
				onPress={
					missing ? sheet.openSheet : () => router.navigate('/groceries')
				}
			>
				{missing
					? `add ${missing} ${shop.waiting ? 'more ' : ''}to groceries`
					: `${shop.waiting} left to buy`}
			</Button>
			<Text
				accessibilityRole="button"
				onPress={start}
				className="text-muted-foreground py-3 text-center text-sm font-semibold"
			>
				cook it now
			</Text>
			{sheet.open ? (
				<Sheet
					title="add to groceries"
					onClose={() => close()}
					foot={
						sheet.buying.length || sheet.changed ? (
							<Button
								{...(sheet.buying.length ? { icon: ShoppingCartIcon } : {})}
								onPress={() => void sheet.save()}
							>
								{sheet.buying.length
									? `add ${sheet.buying.length} to list`
									: 'save'}
							</Button>
						) : undefined
					}
				>
					{sheet.toBuy.length ? (
						<View className="border-foreground/40 rounded-xl border border-dashed px-3">
							{sheet.toBuy.map((row, index) => (
								<ToBuy
									key={row.line}
									row={row}
									first={index === 0}
									amount={sheet.amount(row)}
									none={sheet.none(row)}
									onStep={(by) => sheet.step(row, by)}
									onHome={() => confirmHome(row)}
								/>
							))}
						</View>
					) : null}
					{sheet.listed.length ? (
						<OnTheList
							rows={sheet.listed}
							folded={sheet.toBuy.length > 0}
							onLeave={() => close(() => router.navigate('/groceries'))}
						/>
					) : null}
					{sheet.inPantry.length ? (
						<Fold
							label={`${sheet.inPantry.length} in your pantry`}
							rows={sheet.inPantry}
							open={sheet.pantryOpen}
							onOpenChange={sheet.setPantryOpen}
						>
							{sheet.inPantry.map((row, index) => (
								<Food key={row.line} row={row} first={index === 0} home>
									<Button
										quiet
										small
										onPress={() => sheet.ranOut(row)}
									>{`i'm out`}</Button>
								</Food>
							))}
						</Fold>
					) : null}
				</Sheet>
			) : null}
		</View>
	)
}

// A food and what can be done with it.
function Food({
	row,
	first,
	home = false,
	struck = false,
	note,
	children,
}: {
	row: Row
	first: boolean
	home?: boolean
	struck?: boolean
	note?: ReactNode
	children?: ReactNode
}) {
	const brand = home ? null : (row.elsewhere?.brand ?? row.item?.brand)

	return (
		<Animated.View
			layout={slide}
			entering={FadeIn.duration(200)}
			exiting={FadeOut.duration(150)}
		>
			<View
				className={twMerge(
					'border-border min-h-14 flex-row items-center gap-3 py-1.5',
					!first && 'border-t',
				)}
			>
				<Sprite look={ingredientItemLook(row.line)} size={24} />
				<View className="flex-1">
					<View className="flex-row items-center gap-1.5">
						{home ? (
							<CheckIcon size={12} weight="bold" color={color.basil} />
						) : null}
						<Text
							numberOfLines={home ? 2 : 1}
							className={twMerge(
								'shrink',
								(home || struck) && 'text-muted-foreground',
								struck && 'line-through',
							)}
						>
							{row.name}
							{brand ? (
								<Text className="text-muted-foreground"> · {brand}</Text>
							) : null}
						</Text>
					</View>
					{note}
				</View>
				{children}
			</View>
		</Animated.View>
	)
}

// One to buy, as the list line it'll be. Down to none, it's skipped.
function ToBuy({
	row,
	first,
	amount,
	none,
	onStep,
	onHome,
}: {
	row: Row
	first: boolean
	amount: string
	none: boolean
	onStep: (by: 1 | -1) => void
	onHome: () => void
}) {
	const said = withAmountSaid(amount)
	const least = stepShopping(said, -1) === said

	// How far it is from what the recipe asks, in what's bought.
	const apart = none ? undefined : amountApart(said, withAmountSaid(row.adds))

	return (
		<Food
			row={row}
			first={first}
			struck={none}
			note={
				// A staple not bought is most likely home: one tap says so.
				none && row.staple ? (
					<Text
						accessibilityRole="button"
						onPress={onHome}
						className="text-sm font-semibold underline"
					>
						already have it
					</Text>
				) : undefined
			}
		>
			<View className="items-center gap-0.5">
				<View
					className={twMerge(
						'flex-row items-center rounded-md border',
						none ? 'border-border' : 'bg-kitchen-yolk/40 border-transparent',
						apart && 'border-kitchen-tomato',
						apart?.more && 'border-kitchen-basil',
					)}
				>
					<IconButton
						icon={MinusIcon}
						size={15}
						label={least ? `skip ${row.name}` : `less ${row.name}`}
						disabled={none}
						onPress={() => onStep(-1)}
					/>
					<Text
						accessibilityLiveRegion="polite"
						className="min-w-14 text-center text-sm font-bold tabular-nums"
					>
						{none ? '0' : amountShown(amount)}
					</Text>
					<IconButton
						icon={PlusIcon}
						size={15}
						label={`more ${row.name}`}
						onPress={() => onStep(1)}
					/>
				</View>
				{apart ? (
					<Text className="text-muted-foreground text-xs font-semibold">
						{`${apart.by} ${apart.more ? 'extra' : 'short'}`}
					</Text>
				) : null}
			</View>
		</Food>
	)
}

// Settled foods under one line, with their pictures beside it.
function Fold({
	label,
	rows,
	open,
	onOpenChange,
	children,
}: {
	label: string
	rows: readonly Row[]
	open: boolean
	onOpenChange: (open: boolean) => void
	children: ReactNode
}) {
	const Caret = open ? CaretDownIcon : CaretRightIcon

	return (
		<Animated.View layout={slide}>
			<View className="border-border border-t">
				<Pressable
					accessibilityRole="button"
					accessibilityState={{ expanded: open }}
					onPress={() => onOpenChange(!open)}
					className="min-h-12 flex-row items-center gap-2"
				>
					<Caret size={14} weight="bold" color={color.muted} />
					<Text className="flex-1 text-sm font-bold">{label}</Text>
					{open
						? null
						: rows
								.slice(0, 6)
								.map((row) => (
									<Sprite
										key={row.line}
										look={ingredientItemLook(row.line)}
										size={20}
									/>
								))}
				</Pressable>
				{open ? children : null}
			</View>
		</Animated.View>
	)
}

// On the list for this recipe already: folded while there's more to buy.
function OnTheList({
	rows,
	folded,
	onLeave,
}: {
	rows: readonly Row[]
	folded: boolean
	onLeave: () => void
}) {
	const [open, setOpen] = useState(false)

	const foods = (
		<>
			{rows.map((row, index) => (
				<Food key={row.line} row={row} first={index === 0}>
					<Text className="text-muted-foreground text-sm font-bold tabular-nums">
						{amountShown(row.onList?.text ?? row.adds)}
					</Text>
				</Food>
			))}
			<Text
				accessibilityRole="link"
				onPress={onLeave}
				className="py-3 text-sm font-bold underline"
			>
				see your list
			</Text>
		</>
	)

	return folded ? (
		<Fold
			label={`${rows.length} on your list`}
			rows={rows}
			open={open}
			onOpenChange={setOpen}
		>
			{foods}
		</Fold>
	) : (
		<View>{foods}</View>
	)
}
