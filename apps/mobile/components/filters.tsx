import type { PartCount } from '@cocochef/shared/assistant/meal-parts'
import { pickTree } from '@cocochef/shared/assistant/pick-tree'
import type {
	FilterChoices,
	FilterKey,
} from '@cocochef/shared/discover/use-finder'
import {
	recipeSorts,
	type RecipeSort,
	sortNames,
} from '@cocochef/shared/recipes/loved'
import {
	ArrowsDownUpIcon,
	BoneIcon,
	CaretDownIcon,
	CaretRightIcon,
	CheckIcon,
	ForkKnifeIcon,
	FunnelSimpleIcon,
	GlobeHemisphereWestIcon,
	LinkSimpleIcon,
	MinusIcon,
	PepperIcon,
	ThermometerSimpleIcon,
	TimerIcon,
	XIcon,
	type Icon,
} from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import { ActionSheetIOS, Pressable, ScrollView, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Chip } from '~/components/chip'
import { flagOf, Mark } from '~/components/marks'
import { Sheet } from '~/components/sheet'
import { Button, Field, Text } from '~/components/ui'
import { color } from '~/lib/theme'

const glyphs: Record<FilterKey, Icon> = {
	type: ForkKnifeIcon,
	temp: ThermometerSimpleIcon,
	cuisine: GlobeHemisphereWestIcon,
	flavor: PepperIcon,
	protein: BoneIcon,
	effort: TimerIcon,
	site: LinkSimpleIcon,
}

const sortName = (sort: RecipeSort) => sortNames[sort]

const pill = 'min-h-10 flex-row items-center gap-1.5 rounded-full px-3.5'

// What narrows the list, and its order: a button for every filter, then each
// one in use, with a cross to take it off.
export function FilterRow({
	groups,
	sort,
	onSort,
}: {
	groups: readonly FilterChoices[]
	sort: RecipeSort | undefined
	onSort: (sort: RecipeSort | undefined) => void
}) {
	const [open, setOpen] = useState<FilterKey>()
	const picked = groups.reduce((total, group) => total + group.value.length, 0)

	const pickSort = () =>
		ActionSheetIOS.showActionSheetWithOptions(
			{
				title: 'sort by',
				options: ['best match', ...recipeSorts.map(sortName), 'cancel'],
				cancelButtonIndex: recipeSorts.length + 1,
			},
			(index) => {
				if (index <= recipeSorts.length)
					onSort(index ? recipeSorts[index - 1] : undefined)
			},
		)

	return (
		<>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				keyboardShouldPersistTaps="handled"
				className="-mx-4"
				contentContainerClassName="gap-2 px-4"
			>
				<Pressable
					accessibilityRole="button"
					onPress={() => setOpen('type')}
					className={twMerge(
						pill,
						'border-input border border-dashed active:opacity-60',
					)}
				>
					<FunnelSimpleIcon size={14} weight="bold" color={color.muted} />
					<Text className="text-muted-foreground text-sm font-semibold">
						{picked ? `filter · ${picked}` : 'filter'}
					</Text>
				</Pressable>
				{groups.map((group) => {
					if (!group.value.length) return null
					const Glyph = glyphs[group.key]

					return (
						<View
							key={group.key}
							className="bg-kitchen-eggplant/10 flex-row items-center rounded-full"
						>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`${group.label}: ${group.value.join(', ')}`}
								onPress={() => setOpen(group.key)}
								className={twMerge(pill, 'pr-1 active:opacity-60')}
							>
								<Glyph size={14} weight="bold" color={color.eggplant} />
								<Text className="text-kitchen-eggplant text-sm font-semibold">
									{group.value.length > 1
										? `${group.value[0]} +${group.value.length - 1}`
										: group.value[0]}
								</Text>
							</Pressable>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`clear ${group.label}`}
								hitSlop={6}
								onPress={() => group.onPick([])}
								className="size-9 items-center justify-center active:opacity-60"
							>
								<XIcon size={12} weight="bold" color={color.eggplant} />
							</Pressable>
						</View>
					)
				})}
				<Pressable
					accessibilityRole="button"
					onPress={pickSort}
					className={twMerge(pill, 'active:opacity-60', sort && 'bg-secondary')}
				>
					<ArrowsDownUpIcon size={14} weight="bold" color={color.muted} />
					<Text className="text-muted-foreground text-sm font-semibold">
						{sort ? `by ${sortName(sort)}` : 'sort'}
					</Text>
				</Pressable>
			</ScrollView>
			{open ? (
				<FilterSheet
					groups={groups}
					active={open}
					onActive={setOpen}
					onClose={() => setOpen(undefined)}
				/>
			) : null}
		</>
	)
}

// Every filter in one sheet: the kinds along the top, the one chosen's boxes
// to tick below, each tick applied as it lands.
function FilterSheet({
	groups,
	active,
	onActive,
	onClose,
}: {
	groups: readonly FilterChoices[]
	active: FilterKey
	onActive: (key: FilterKey) => void
	onClose: () => void
}) {
	const group = groups.find((each) => each.key === active)

	return (
		<Sheet
			title="filters"
			onClose={onClose}
			foot={<Button onPress={onClose}>show recipes</Button>}
		>
			<View className="flex-row flex-wrap gap-2">
				{groups.map((each) => (
					<Chip
						key={each.key}
						on={each.key === active}
						onPress={() => onActive(each.key)}
					>
						{each.value.length
							? `${each.label} · ${each.value.length}`
							: each.label}
					</Chip>
				))}
			</View>
			{group ? <Choices key={group.key} group={group} /> : null}
		</Sheet>
	)
}

function Choices({ group }: { group: FilterChoices }) {
	const { options, value, onPick } = group

	if (!options.length)
		return (
			<Text className="text-muted-foreground text-sm">
				nothing left with these filters
			</Text>
		)

	if (options.some((option) => option.region)) return <Tree group={group} />

	return (
		<View>
			{options.map((option) => (
				<Choice
					key={option.name}
					option={option}
					checked={value.includes(option.name)}
					onToggle={() =>
						onPick(
							value.includes(option.name)
								? value.filter((name) => name !== option.name)
								: [...value, option.name],
						)
					}
				>
					{group.key === 'site' ? null : <Mark name={option.name} />}
				</Choice>
			))}
		</View>
	)
}

// Regions and their countries, or proteins and their cuts.
function Tree({ group }: { group: FilterChoices }) {
	const { options, value, onPick, within = 'kinds' } = group
	const [query, setQuery] = useState('')

	const [open, setOpen] = useState<ReadonlySet<string>>(
		() =>
			new Set(
				options.flatMap((option) =>
					option.region && value.includes(option.name) ? [option.region] : [],
				),
			),
	)

	const tree = pickTree({ options, value, query })
	const countries = group.key === 'cuisine'

	const child = (option: PartCount, indent: boolean) => (
		<Choice
			key={option.name}
			option={option}
			indent={indent}
			checked={tree.isPicked(option)}
			onToggle={() => onPick(tree.toggleChild(option))}
		>
			{option.flag ? <Text>{flagOf(option.flag)}</Text> : null}
		</Choice>
	)

	return (
		<View className="gap-2">
			{countries ? (
				<Field
					accessibilityLabel="find a country"
					placeholder="find a country"
					value={query}
					onChangeText={setQuery}
					autoCapitalize="none"
					autoCorrect={false}
					clearButtonMode="while-editing"
				/>
			) : null}
			{countries && tree.popular.length ? (
				<View className="border-border border-b pb-2">
					<Text className="text-muted-foreground pt-1 text-xs font-bold">
						popular
					</Text>
					{tree.popular.map((option) => child(option, false))}
				</View>
			) : null}
			<View>
				{tree.tops.map((top) => {
					const { name } = top.option
					const expanded = open.has(name) || top.found
					const Caret = expanded ? CaretDownIcon : CaretRightIcon

					return (
						<View key={name}>
							<View className="flex-row items-center">
								<Choice
									option={top.option}
									checked={top.whole}
									mixed={top.some}
									onToggle={() => onPick(top.toggled)}
								>
									{countries ? null : <Mark name={name} />}
								</Choice>
								{top.children.length ? (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`${expanded ? 'hide' : 'show'} ${name} ${within}`}
										accessibilityState={{ expanded }}
										onPress={() =>
											setOpen((now) => {
												const next = new Set(now)

												if (expanded) next.delete(name)
												else next.add(name)

												return next
											})
										}
										className="size-11 items-center justify-center active:opacity-60"
									>
										<Caret size={14} weight="bold" color={color.muted} />
									</Pressable>
								) : null}
							</View>
							{expanded
								? top.children.map((option) => child(option, true))
								: null}
						</View>
					)
				})}
				{query.trim() && !tree.tops.length ? (
					<Text className="text-muted-foreground py-2 text-sm">
						no {within} by that name
					</Text>
				) : null}
			</View>
		</View>
	)
}

// One choice with a box to tick, its mark, and its name. One nothing in the
// list has can't be picked, only taken off.
function Choice({
	option,
	checked,
	mixed = false,
	indent = false,
	onToggle,
	children,
}: {
	option: PartCount
	checked: boolean
	mixed?: boolean
	indent?: boolean
	onToggle: () => void
	children?: ReactNode
}) {
	const off = option.count === 0 && !checked && !mixed
	const Tick = mixed ? MinusIcon : CheckIcon

	return (
		<Pressable
			accessibilityRole="checkbox"
			accessibilityLabel={option.name}
			accessibilityState={{ checked: mixed ? 'mixed' : checked, disabled: off }}
			disabled={off}
			onPress={onToggle}
			className={twMerge(
				'min-h-11 flex-1 flex-row items-center gap-3 active:opacity-60',
				indent && 'flex-none pl-8',
				off && 'opacity-40',
			)}
		>
			<View
				className={twMerge(
					'border-input size-5 items-center justify-center rounded-md border',
					(checked || mixed) && 'bg-foreground border-foreground',
				)}
			>
				{checked || mixed ? (
					<Tick size={12} weight="bold" color={color.background} />
				) : null}
			</View>
			{children}
			<Text numberOfLines={1} className="flex-1 text-sm font-semibold">
				{option.name}
			</Text>
		</Pressable>
	)
}
