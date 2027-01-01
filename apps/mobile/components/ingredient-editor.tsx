import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { suggestFoods } from '@cocochef/shared/pantry/suggest'
import {
	blocksOf,
	gatherBlock,
	moveBlock,
	moveIntoBlock,
} from '@cocochef/shared/recipes/blocks'
import { splitIngredientAmount } from '@cocochef/shared/recipes/ingredient-line'
import {
	addLines,
	isBlank,
	isHeading,
	joinRow,
	lineOf,
	mainSection,
	newHeading,
	newRow,
	orBlank,
	pasteRows,
	settleTyped,
	splitRow,
	toRows,
	type Caret,
	type Edited,
	type IngredientRow,
} from '@cocochef/shared/recipes/ingredient-rows'
import { lineCompletion } from '@cocochef/shared/recipes/line-completion'
import { pastedIngredients } from '@cocochef/shared/recipes/paste'
import { typedBreak } from '@cocochef/shared/recipes/typed-break'
import {
	useAmountGuesses,
	useRegroupOffer,
	useSectionIdeas,
	useSectionLines,
	useSectionName,
} from '@cocochef/shared/recipes/use-ingredient-help'
import * as Haptics from 'expo-haptics'
import {
	ArrowUUpLeftIcon,
	CheckIcon,
	DotsSixVerticalIcon,
	DotsThreeIcon,
	PlusIcon,
	SparkleIcon,
	WarningCircleIcon,
	XIcon,
} from 'phosphor-react-native'
import { useRef, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import type Animated from 'react-native-reanimated'
import type { AnimatedRef } from 'react-native-reanimated'
import Sortable from 'react-native-sortables'
import { twMerge } from 'tailwind-merge'

import { AmountBar } from '~/components/amount-bar'
import { Chip } from '~/components/chip'
import { showMenu } from '~/components/menu'
import { SectionTitle } from '~/components/section-title'
import { Sprite } from '~/components/sprite'
import { Button, IconButton, Text } from '~/components/ui'
import { useRowFocus } from '~/lib/row-focus'
import { color } from '~/lib/theme'

// The ingredients being written, one line each, and which one is in use.
export function useIngredientRows(start: () => IngredientRow[]) {
	const [rows, setRows] = useState(() => orBlank(start()))
	const [inUse, setInUse] = useState<string>()
	const { moveTo, isNext, focus, field } = useRowFocus()
	// Where the caret stands in the line in use.
	const at = useRef({ start: 0, end: 0 })

	const putCaret = (caret: Caret) => {
		moveTo(caret)
		at.current = { start: caret.at, end: caret.at }
	}

	const change = (next: (current: IngredientRow[]) => IngredientRow[]) =>
		setRows((current) => orBlank(next(current)))

	const edit = (edited: Edited | undefined) => {
		if (!edited) return
		putCaret(edited.caret)
		change(() => edited.rows)
	}

	const setText = (id: string, text: string) =>
		change((current) =>
			current.map((row) => (row.id === id ? { ...row, text } : row)),
		)

	return {
		rows,
		inUse: rows.find((row) => row.id === inUse),
		at,
		field,
		change,
		edit,
		setText,
		use: setInUse,
		// A line left blank goes when the cook moves on, unless it is all there is.
		leave: (id: string) => {
			setInUse((current) => (current === id ? undefined : current))
			setRows((current) =>
				current.length > 1 &&
				current.some((row) => row.id === id && isBlank(row)) &&
				!isNext(id)
					? current.filter((row) => row.id !== id)
					: current,
			)
		},
		// Rewrites a line from the bar over the keyboard, the caret kept as far
		// from the end as it was, so it stays in the food.
		rewrite: (row: IngredientRow, text: string) => {
			const fromEnd = row.text.length - at.current.start
			putCaret({ id: row.id, at: Math.max(0, text.length - fromEnd) })
			setText(row.id, text)
		},
		focus,
		restart: (lines: IngredientRow[]) => setRows(orBlank(lines)),
	}
}

export type IngredientRows = ReturnType<typeof useIngredientRows>

// A section with lines needs a name, or its lines would be saved into the
// section above.
export const namelessSections = (rows: IngredientRow[]) =>
	blocksOf(rows, isHeading).flatMap(({ head, rows: lines }) =>
		head && !head.text.trim() && lines.some((line) => !isBlank(line))
			? [head]
			: [],
	)

// The ingredients, written like a note: one line each, amount and food
// together, set out as a printed card until it's tapped. Return splits a line
// at the caret, and one ending in a colon becomes the name of a section. A
// line moves by the dots beside it.
export function IngredientEditor({
	list,
	title,
	steps,
	flagged,
	scroller,
	onFocus,
}: {
	list: IngredientRows
	// The recipe's name and steps, which suggestions come from.
	title: string
	steps: string[]
	// Saving was tried: sections still without a name are marked.
	flagged: boolean
	scroller: AnimatedRef<Animated.ScrollView>
	onFocus: () => void
}) {
	const { rows, change } = list
	const [declined, setDeclined] = useState(false)

	const [applied, setApplied] = useState<{
		before: IngredientRow[]
		after: IngredientRow[]
	}>()

	// Sections named here, which suggest their lines.
	const [named, setNamed] = useState<ReadonlySet<string>>(new Set())
	// Lines picked by their pictures, to gather into a section or remove.
	const [pickedIds, setPicked] = useState<ReadonlySet<string>>(new Set())

	// Without those removed since, one by one.
	const picked = new Set(
		rows.flatMap(({ id }) => (pickedIds.has(id) ? [id] : [])),
	)

	// The grouping just taken, while the list is still as it left it.
	const taken = applied?.after === rows ? applied : undefined
	const offer = useRegroupOffer(rows, steps, !declined && !taken)
	const guessOf = useAmountGuesses(rows, title)

	const blocks = blocksOf(rows, isHeading)
	const heads = rows.filter(isHeading)
	const lines = rows.flatMap((row) => lineOf(row) || [])
	const nameless = flagged ? namelessSections(rows) : []

	// The first lines have no name of their own while a section follows them.
	const loose = heads.length > 0 && blocks[0]?.head === undefined

	const nameHead = (text: string) => {
		const head = newHeading(text)
		list.edit({
			rows: [head, ...rows],
			caret: { id: head.id, at: text.length },
		})
	}

	const addTo = (block: (typeof blocks)[number] | undefined) => {
		const last = block?.rows.at(-1)

		// Types into a blank last line rather than stacking another.
		if (last && isBlank(last)) {
			list.focus(last.id)

			return
		}

		const added = newRow()
		const end = last ?? block?.head
		const at = end ? rows.indexOf(end) + 1 : rows.length

		list.edit({
			rows: [...rows.slice(0, at), added, ...rows.slice(at)],
			caret: { id: added.id, at: 0 },
		})
	}

	const addSection = (from: IngredientRow[], head: IngredientRow) => {
		setNamed((current) => new Set(current).add(head.id))
		list.edit({ rows: from, caret: { id: head.id, at: 0 } })
	}

	const moveHead = (head: IngredientRow, by: -1 | 1) => {
		const next = heads[heads.indexOf(head) + by]

		if (next) change((current) => moveBlock(current, isHeading, head, next))
		else if (by === -1 && loose) {
			// Above the first lines, which take their default name.
			const main = newHeading(mainSection)
			change((current) => moveBlock([main, ...current], isHeading, head, main))
		}
	}

	const headMenu = (head: IngredientRow) =>
		showMenu([
			...(heads[0] === head && !loose
				? []
				: [{ label: 'move up', onPress: () => moveHead(head, -1) }]),
			...(heads.at(-1) === head
				? []
				: [{ label: 'move down', onPress: () => moveHead(head, 1) }]),
			{
				label: 'remove section, keep its lines',
				onPress: () =>
					change((current) => current.filter((row) => row.id !== head.id)),
			},
		])

	const pick = (id: string) => {
		void Haptics.selectionAsync()
		setPicked((current) => {
			const next = new Set(current)

			if (!next.delete(id)) next.add(id)

			return next
		})
	}

	// The picked lines, into a section that's there already.
	const moveMenu = () => {
		const into = (head: IngredientRow | undefined) => () => {
			change((current) =>
				moveIntoBlock(
					current,
					isHeading,
					new Set(current.filter((each) => picked.has(each.id))),
					head,
				),
			)
			setPicked(new Set())
		}

		showMenu([
			...(loose ? [{ label: mainSection, onPress: into(undefined) }] : []),
			...heads.flatMap((head) =>
				head.text.trim()
					? [{ label: head.text.trim(), onPress: into(head) }]
					: [],
			),
		])
	}

	const row = (item: IngredientRow) => {
		if (!item.heading)
			return (
				<Line
					row={item}
					list={list}
					first={rows[0] === item && rows.length === 1}
					guess={guessOf(item)}
					picking={picked.size > 0}
					picked={picked.has(item.id)}
					onPick={() => pick(item.id)}
					onFocus={onFocus}
				/>
			)

		const block = blocks.find((each) => each.head === item)

		return (
			<Heading
				row={item}
				list={list}
				title={title}
				lines={(block?.rows ?? []).flatMap((line) => line.text.trim() || [])}
				all={lines}
				asked={named.has(item.id)}
				flagged={nameless.includes(item)}
				onAdd={() => addTo(block)}
				onAddLines={(added) =>
					change((current) => {
						const at = current.indexOf(block?.rows.at(-1) ?? item) + 1

						return [
							...current.slice(0, at),
							...toRows(added),
							...current.slice(at),
						]
					})
				}
				onMenu={() => headMenu(item)}
				onFocus={onFocus}
			/>
		)
	}

	return (
		<View className="gap-2">
			<SectionTitle>ingredients</SectionTitle>
			{taken ? (
				<Offer
					says={`organized into ${taken.after.filter(isHeading).length} sections`}
				>
					<IconButton
						icon={ArrowUUpLeftIcon}
						size={16}
						label="undo"
						tint={color.eggplant}
						onPress={() => {
							setApplied(undefined)
							change(() => taken.before)
						}}
					/>
				</Offer>
			) : offer ? (
				<Offer
					says="organize by when things go in"
					onPress={() => {
						setApplied({ before: rows, after: offer })
						change(() => offer)
					}}
				>
					<IconButton
						icon={XIcon}
						size={14}
						label="not now"
						tint={color.eggplant}
						onPress={() => setDeclined(true)}
					/>
				</Offer>
			) : null}
			{picked.size ? (
				<View className="bg-kitchen-eggplant/10 flex-row items-center gap-1 rounded-xl pr-2">
					<IconButton
						icon={XIcon}
						size={16}
						label="stop picking"
						onPress={() => setPicked(new Set())}
					/>
					<Text className="text-kitchen-eggplant flex-1 text-sm font-bold">
						{picked.size} picked
					</Text>
					<Button
						quiet
						small
						onPress={() => {
							change((current) =>
								current.filter((each) => !picked.has(each.id)),
							)
							setPicked(new Set())
						}}
					>
						remove
					</Button>
					{heads.some((head) => head.text.trim()) ? (
						<Button quiet small onPress={moveMenu}>
							move to
						</Button>
					) : null}
					<Button
						small
						onPress={() => {
							const head = newHeading()
							const chosen = new Set(rows.filter((each) => picked.has(each.id)))
							addSection(gatherBlock(rows, isHeading, chosen, head), head)
							setPicked(new Set())
						}}
					>
						make section
					</Button>
				</View>
			) : null}
			<View className="border-input bg-card overflow-hidden rounded-xl border">
				{loose ? (
					<View className="bg-secondary min-h-12 flex-row items-center pr-1 pl-4">
						<TextInput
							accessibilityLabel="name of the first section"
							placeholder={mainSection}
							placeholderTextColor={color.muted}
							value=""
							onChangeText={nameHead}
							onFocus={onFocus}
							className="text-foreground min-h-12 flex-1 text-base font-bold"
						/>
						<NameGuess
							title={title}
							lines={(blocks[0]?.rows ?? []).flatMap(
								(line) => line.text.trim() || [],
							)}
							onUse={nameHead}
						/>
						<IconButton
							icon={PlusIcon}
							size={16}
							label={`add to ${mainSection}`}
							onPress={() => addTo(blocks[0])}
						/>
					</View>
				) : null}
				<Sortable.Grid
					columns={1}
					data={rows}
					keyExtractor={(item) => item.id}
					renderItem={({ item }) => row(item)}
					customHandle
					hapticsEnabled
					overDrag="none"
					activeItemScale={1.02}
					scrollableRef={scroller}
					onDragEnd={({ data }) => change(() => data)}
				/>
				<View className="border-border flex-row border-t">
					<AddButton onPress={() => addTo(blocks.at(-1))}>ingredient</AddButton>
					<View className="bg-border w-px" />
					<AddButton
						onPress={() => {
							const head = newHeading()
							addSection([...rows.filter((each) => !isBlank(each)), head], head)
						}}
					>
						section
					</AddButton>
				</View>
			</View>
			<Ideas
				title={title}
				lines={lines}
				onAdd={(added, heading) =>
					change((current) => addLines(current, added, heading))
				}
			/>
		</View>
	)
}

export const AddButton = ({
	children,
	label = `add ${children}`,
	onPress,
}: {
	children: string
	label?: string
	onPress: () => void
}) => (
	<Pressable
		accessibilityRole="button"
		accessibilityLabel={label}
		onPress={onPress}
		className="min-h-12 flex-1 flex-row items-center justify-center gap-2 active:opacity-60"
	>
		<PlusIcon size={14} weight="bold" color={color.muted} />
		<Text className="text-muted-foreground text-sm font-semibold">
			{children}
		</Text>
	</Pressable>
)

// What moves a row: held, then dragged.
export const Grip = ({ hidden = false }: { hidden?: boolean }) => (
	<Sortable.Handle>
		<View
			className={twMerge(
				'min-h-12 w-8 items-center justify-center',
				hidden && 'opacity-0',
			)}
		>
			<DotsSixVerticalIcon size={18} weight="bold" color={color.muted} />
		</View>
	</Sortable.Handle>
)

const Offer = ({
	says,
	onPress,
	children,
}: {
	says: string
	onPress?: () => void
	children: ReactNode
}) => (
	<View className="bg-kitchen-eggplant/10 flex-row items-center self-start rounded-full">
		<Pressable
			accessibilityRole={onPress ? 'button' : 'text'}
			disabled={!onPress}
			onPress={onPress}
			className="min-h-11 flex-row items-center gap-2 pl-4 active:opacity-60"
		>
			<SparkleIcon size={16} weight="fill" color={color.eggplant} />
			<Text className="text-kitchen-eggplant text-sm font-bold">{says}</Text>
		</Pressable>
		{children}
	</View>
)

function Line({
	row,
	list,
	first,
	guess,
	picking,
	picked,
	onPick,
	onFocus,
}: {
	row: IngredientRow
	list: IngredientRows
	// The only line, which says what goes there.
	first: boolean
	guess: string | undefined
	picking: boolean
	picked: boolean
	onPick: () => void
	onFocus: () => void
}) {
	const using = list.inUse?.id === row.id
	const blank = isBlank(row)
	const { amount, name } = splitIngredientAmount(row.text)
	const look = blank ? undefined : ingredientItemLook(row.text)

	const typed = (text: string) => {
		// Told of the text before the caret, so where it is now is worked out.
		const caret = list.at.current.start + text.length - row.text.length
		const broken = typedBreak(row.text, text, caret)

		// Return that came as a break in the text, not as a submit.
		if (broken) {
			const line = { ...row, text: broken.text }
			const next = list.rows.map((each) => (each.id === row.id ? line : each))
			list.edit(
				splitRow(next, line, broken.at, broken.at) ?? {
					rows: next,
					caret: { id: row.id, at: broken.at },
				},
			)

			return
		}

		if (text.includes('\n')) {
			const pasted = pasteRows(list.rows, row, pastedIngredients(text))

			if (pasted) list.edit(pasted)
			else list.setText(row.id, text.replaceAll(/\s*\n\s*/g, ' ').trim())

			return
		}

		const settled = settleTyped(text, Math.max(0, caret))

		if (settled.at === undefined) list.setText(row.id, settled.text)
		else
			list.edit({
				rows: list.rows.map((each) =>
					each.id === row.id ? { ...row, text: settled.text } : each,
				),
				caret: { id: row.id, at: settled.at },
			})
	}

	return (
		<View
			className={twMerge(
				'border-border bg-card flex-row items-start border-b',
				picked && 'bg-kitchen-eggplant/10',
			)}
		>
			<Grip hidden={blank} />
			<Pressable
				accessibilityRole="checkbox"
				accessibilityLabel={`pick ${row.text.trim()}`}
				accessibilityState={{ checked: picked }}
				disabled={blank}
				onPress={onPick}
				className="h-12 w-9 items-center justify-center"
			>
				{picking && !blank ? (
					<View
						className={twMerge(
							'border-foreground/40 size-6 items-center justify-center rounded-full border',
							picked && 'bg-kitchen-eggplant border-kitchen-eggplant',
						)}
					>
						{picked ? (
							<CheckIcon size={14} weight="bold" color={color.background} />
						) : null}
					</View>
				) : (
					<Sprite look={look} size={24} />
				)}
			</Pressable>
			<View className="min-h-12 flex-1">
				<TextInput
					ref={list.field(row.id)}
					accessibilityLabel={blank ? 'new ingredient' : row.text}
					placeholder={first ? '2 tbsp miso' : ''}
					placeholderTextColor={color.muted}
					value={row.text}
					multiline
					scrollEnabled={false}
					submitBehavior="submit"
					returnKeyType="next"
					autoCapitalize="none"
					maxLength={5000}
					onChangeText={typed}
					onSelectionChange={({ nativeEvent }) => {
						list.at.current = nativeEvent.selection
					}}
					onKeyPress={({ nativeEvent }) => {
						const { start, end } = list.at.current

						if (nativeEvent.key === 'Backspace' && !start && !end)
							list.edit(joinRow(list.rows, row))
					}}
					onSubmitEditing={() =>
						list.edit(
							splitRow(
								list.rows,
								row,
								list.at.current.start,
								list.at.current.end,
							),
						)
					}
					onFocus={() => {
						list.use(row.id)
						onFocus()
					}}
					onBlur={() => list.leave(row.id)}
					className={twMerge(
						'text-foreground min-h-12 px-2 pt-3 pb-3 text-base',
						// Set out as a card until it's tapped; the field lies over the
						// card, unseen, so a tap lands in it.
						!using && !blank && 'absolute inset-0 opacity-0',
					)}
				/>
				{using || blank ? null : (
					<View
						pointerEvents="box-none"
						className="min-h-12 flex-row gap-2 px-2 py-3"
					>
						{amount || !guess ? (
							<Text
								pointerEvents="none"
								className="w-20 font-bold tabular-nums"
							>
								{amount}
							</Text>
						) : (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`use ${guess} for ${row.text.trim()}`}
								hitSlop={8}
								onPress={() =>
									list.setText(row.id, `${guess} ${row.text.trim()}`)
								}
								className="border-foreground/30 w-20 self-start rounded-md border border-dashed px-1.5 active:opacity-60"
							>
								<Text
									numberOfLines={1}
									className="text-muted-foreground text-sm font-semibold"
								>
									{guess}
								</Text>
							</Pressable>
						)}
						<Text pointerEvents="none" className="flex-1">
							{name}
						</Text>
					</View>
				)}
			</View>
			{blank ? null : (
				<IconButton
					icon={XIcon}
					size={14}
					tint={color.muted}
					label={`remove ${row.text.trim()}`}
					onPress={() =>
						list.change((current) =>
							current.filter((each) => each.id !== row.id),
						)
					}
				/>
			)}
		</View>
	)
}

// A section's name, as a band across the list.
function Heading({
	row,
	list,
	title,
	lines,
	all,
	asked,
	flagged,
	onAdd,
	onAddLines,
	onMenu,
	onFocus,
}: {
	row: IngredientRow
	list: IngredientRows
	title: string
	lines: string[]
	all: string[]
	asked: boolean
	flagged: boolean
	onAdd: () => void
	onAddLines: (lines: string[]) => void
	onMenu: () => void
	onFocus: () => void
}) {
	const { section, found, finish } = useSectionLines({
		title,
		section: row.text,
		asked,
		lines: all,
	})

	const foods = found.map((line) => splitIngredientAmount(line).name)
	const name = row.text.trim() || 'this section'

	return (
		<View className="border-border bg-secondary border-b">
			<View
				className={twMerge(
					'min-h-12 flex-row items-center pr-1 pl-4',
					flagged && 'bg-kitchen-tomato/15',
				)}
			>
				{flagged ? (
					<View className="pr-2">
						<WarningCircleIcon size={16} weight="fill" color={color.tomato} />
					</View>
				) : null}
				<TextInput
					ref={list.field(row.id)}
					accessibilityLabel="section name"
					placeholder="name it, like spice blend"
					placeholderTextColor={color.muted}
					value={row.text}
					autoCapitalize="none"
					returnKeyType="next"
					submitBehavior="submit"
					maxLength={500}
					onChangeText={(text) => list.setText(row.id, text)}
					onSubmitEditing={() => {
						if (row.text.trim()) onAdd()
					}}
					onFocus={() => {
						list.use(row.id)
						onFocus()
					}}
					onBlur={() => list.leave(row.id)}
					className="text-foreground min-h-12 flex-1 text-base font-bold"
				/>
				{row.text.trim() ? null : (
					<NameGuess
						title={title}
						lines={lines}
						onUse={(guess) => list.setText(row.id, guess)}
					/>
				)}
				<IconButton
					icon={PlusIcon}
					size={16}
					label={`add to ${name}`}
					onPress={onAdd}
				/>
				<IconButton
					icon={DotsThreeIcon}
					size={18}
					label={`move or remove ${name}`}
					onPress={onMenu}
				/>
			</View>
			{found.length ? (
				<View className="bg-kitchen-eggplant/5 min-h-11 flex-row items-center gap-2 pr-1 pl-4">
					<SparkleIcon size={14} weight="fill" color={color.eggplant} />
					<Text
						numberOfLines={1}
						accessibilityLabel={`suggested for ${section}: ${found.join(', ')}`}
						className="flex-1 text-sm"
					>
						{foods.slice(0, 3).join(', ')}
						{foods.length > 3 ? ` +${foods.length - 3}` : ''}
					</Text>
					<Button
						quiet
						small
						onPress={() => {
							onAddLines(found)
							finish()
						}}
					>
						{`add ${found.length === 1 ? 'it' : found.length}`}
					</Button>
					<IconButton
						icon={XIcon}
						size={14}
						label={`no thanks to suggestions for ${section}`}
						onPress={finish}
					/>
				</View>
			) : null}
		</View>
	)
}

// A name a section could take, from what is in it.
function NameGuess({
	title,
	lines,
	onUse,
}: {
	title: string
	lines: string[]
	onUse: (name: string) => void
}) {
	const name = useSectionName(title, lines)

	if (!name) return null

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`name it ${name}`}
			hitSlop={8}
			onPress={() => onUse(name)}
			className="border-kitchen-eggplant/40 bg-background min-h-8 flex-row items-center gap-1 rounded-full border border-dashed px-2.5 active:opacity-60"
		>
			<SparkleIcon size={12} weight="fill" color={color.eggplant} />
			<Text className="text-kitchen-eggplant text-xs font-semibold">
				{name}
			</Text>
		</Pressable>
	)
}

// Sections the recipe's name suggests: one chip each, opened one at a time to
// see its lines, and taken whole or waved off.
function Ideas({
	title,
	lines,
	onAdd,
}: {
	title: string
	lines: string[]
	onAdd: (lines: string[], heading: string) => void
}) {
	const { sections, hidden, dismiss, restore } = useSectionIdeas(title, lines)
	const [open, setOpen] = useState<string>()

	if (!sections.length && !hidden) return null

	const shown = sections.find((section) => section.heading === open)

	const finish = (heading: string) => {
		dismiss(heading)
		setOpen(undefined)
	}

	return (
		<View className="gap-2">
			<View className="flex-row flex-wrap items-center gap-2">
				<SparkleIcon size={14} weight="fill" color={color.eggplant} />
				<Text className="text-kitchen-eggplant text-xs font-bold">
					might need
				</Text>
				{sections.map(({ heading, ingredients }) => (
					<Chip
						key={heading}
						on={heading === open}
						onPress={() => setOpen(heading === open ? undefined : heading)}
					>
						{`${heading} · ${ingredients.length}`}
					</Chip>
				))}
				{hidden ? (
					<Pressable accessibilityRole="button" hitSlop={8} onPress={restore}>
						<Text className="text-muted-foreground text-xs font-semibold">
							{hidden} hidden
						</Text>
					</Pressable>
				) : null}
			</View>
			{shown ? (
				<View className="border-kitchen-eggplant/40 bg-kitchen-eggplant/5 gap-2 rounded-xl border border-dashed p-4">
					{shown.ingredients.map((ingredient) => (
						<View key={ingredient.line} className="flex-row items-center gap-3">
							<Sprite look={ingredientItemLook(ingredient.line)} size={24} />
							<Text className="flex-1">{ingredient.line}</Text>
							{ingredient.inPantry ? (
								<Text className="text-kitchen-basil text-xs font-semibold">
									in pantry
								</Text>
							) : null}
						</View>
					))}
					<View className="flex-row gap-2 pt-1">
						<Button
							small
							onPress={() => {
								onAdd(
									shown.ingredients.map((ingredient) => ingredient.line),
									shown.heading,
								)
								finish(shown.heading)
							}}
						>
							{`add these ${shown.ingredients.length}`}
						</Button>
						<Button quiet small onPress={() => finish(shown.heading)}>
							no thanks
						</Button>
					</View>
				</View>
			) : null}
		</View>
	)
}

// Over the keyboard while a line is in use: foods that finish the word, and
// its amount.
export function LineBar({ list }: { list: IngredientRows }) {
	const row = list.inUse

	if (!row || row.heading || isBlank(row)) return null

	const rewrite = (text: string) => list.rewrite(row, text)
	const query = lineCompletion.query(row.text)
	const foods = suggestFoods(query)
	const settled = foods.length === 1 && foods[0] === query.trim().toLowerCase()

	return (
		<View className="border-border bg-card gap-2 border-t py-2">
			{foods.length && !settled ? (
				<ScrollView
					horizontal
					keyboardShouldPersistTaps="always"
					showsHorizontalScrollIndicator={false}
					contentContainerClassName="gap-2 px-4"
				>
					{foods.map((food) => (
						<Chip
							key={food}
							onPress={() => rewrite(lineCompletion.apply(row.text, food))}
						>
							{food}
						</Chip>
					))}
				</ScrollView>
			) : null}
			<AmountBar line={row.text} onChange={rewrite} />
		</View>
	)
}
