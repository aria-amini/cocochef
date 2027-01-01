import { pastedStepLines } from '@cocochef/shared/recipes/paste'
import {
	addStepSection,
	dropStep,
	type EditedSteps,
	isStep,
	isSub,
	joinStep,
	leaveStep,
	splitStep,
	stepLabels,
	toStepRows,
	type StepRow,
} from '@cocochef/shared/recipes/step-rows'
import { typedBreak } from '@cocochef/shared/recipes/typed-break'
import { TextIndentIcon, TextOutdentIcon, XIcon } from 'phosphor-react-native'
import { useRef, useState } from 'react'
import { TextInput, View } from 'react-native'
import type Animated from 'react-native-reanimated'
import type { AnimatedRef } from 'react-native-reanimated'
import Sortable from 'react-native-sortables'
import { twMerge } from 'tailwind-merge'

import { AddButton, Grip } from '~/components/ingredient-editor'
import { SectionTitle } from '~/components/section-title'
import { IconButton, Text } from '~/components/ui'
import { useRowFocus } from '~/lib/row-focus'
import { color } from '~/lib/theme'

// One step per row, in the order you cook. Return splits a step at the caret, so
// at its end it starts the next one, and one ending in a colon names a section.
// A pasted list splits into rows. A row can be indented into a sub-step of the
// one above, and a step moved by its dots takes its sub-steps along.
export function StepEditor({
	rows,
	onChange,
	scroller,
	onFocus,
}: {
	rows: StepRow[]
	onChange: (next: (current: StepRow[]) => StepRow[]) => void
	scroller: AnimatedRef<Animated.ScrollView>
	onFocus: () => void
}) {
	const [inUse, setInUse] = useState<string>()
	const { moveTo, isNext, focus, field } = useRowFocus()
	// The step being written, and where the caret stands in it.
	const writing = useRef<string>(undefined)
	const at = useRef({ start: 0, end: 0 })
	const numbered = stepLabels(rows)

	const edit = (edited: EditedSteps | undefined) => {
		if (!edited) return
		const { caret } = edited
		moveTo(caret)
		at.current = { start: caret.at, end: caret.at }
		// The caret may only move, with no rows to change.
		onChange(() => [...edited.rows])
	}

	const update = (id: string, patch: Partial<StepRow>) =>
		onChange((current) =>
			current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
		)

	const insertAfter = (index: number, added: StepRow[]) => {
		const last = added.at(-1)

		if (last) moveTo({ id: last.id, at: last.text.length })
		onChange((current) => [
			...current.slice(0, index + 1),
			...added,
			...current.slice(index + 1),
		])
	}

	const remove = (id: string) =>
		onChange((current) =>
			current.length === 1
				? toStepRows([])
				: current.filter((row) => row.id !== id),
		)

	const step = (row: StepRow) => {
		const index = rows.indexOf(row)
		const label = numbered[index]
		const blank = !row.text.trim()

		// A blank step with one under it is a section waiting for its name.
		const naming = blank && isStep(row, index) && !!rows[index + 1]?.nested

		return (
			<View
				className={twMerge(
					'border-border bg-card flex-row items-start border-b',
					isSub(row, index) && 'pl-7',
				)}
			>
				<Grip hidden={blank} />
				<Text className="text-muted-foreground w-7 pt-3.5 text-sm font-semibold tabular-nums">
					{label}
				</Text>
				<TextInput
					ref={field(row.id)}
					accessibilityLabel={`step ${label}`}
					placeholder={
						// Only the first and last say what goes there, and a new section.
						naming
							? 'name it, like the sauce'
							: index === 0
								? 'boil the pasta'
								: index === rows.length - 1
									? 'what comes next'
									: ''
					}
					placeholderTextColor={color.muted}
					value={row.text}
					multiline
					scrollEnabled={false}
					submitBehavior="submit"
					returnKeyType="next"
					onChangeText={(text) => {
						const caret = at.current.start + text.length - row.text.length
						const broken = typedBreak(row.text, text, caret)

						// Return that came as a break in the text, not as a submit.
						if (broken) {
							const typed = { ...row, text: broken.text }
							const next = rows.map((each) => (each === row ? typed : each))
							edit(
								splitStep(next, typed, broken.at, broken.at) ?? {
									rows: next,
									caret: { id: row.id, at: broken.at },
								},
							)

							return
						}

						// A step can hold line breaks of its own; only more of them is a
						// list pasted in.
						if (text.split('\n').length <= row.text.split('\n').length) {
							update(row.id, { text })

							return
						}

						const [first, ...rest] = pastedStepLines(text)

						update(row.id, { text: first?.text ?? '' })

						if (rest.length) insertAfter(index, toStepRows(rest))
					}}
					onKeyPress={({ nativeEvent }) => {
						const { start, end } = at.current

						if (nativeEvent.key === 'Backspace' && !start && !end)
							edit(joinStep(rows, row))
					}}
					onSelectionChange={({ nativeEvent }) => {
						at.current = nativeEvent.selection
					}}
					onSubmitEditing={() =>
						edit(splitStep(rows, row, at.current.start, at.current.end))
					}
					onFocus={() => {
						writing.current = row.id
						setInUse(row.id)
						onFocus()
					}}
					onBlur={() => {
						setInUse((current) => (current === row.id ? undefined : current))

						if (writing.current === row.id) writing.current = undefined

						// Once the focus has settled on what the cook went to.
						setTimeout(
							() =>
								onChange((current) =>
									leaveStep(
										current,
										row.id,
										(id) => writing.current === id || isNext(id),
									),
								),
							100,
						)
					}}
					className="text-foreground min-h-12 flex-1 px-1 pt-3 pb-3 text-base"
				/>
				{index > 0 && inUse === row.id ? (
					<IconButton
						icon={row.nested ? TextOutdentIcon : TextIndentIcon}
						size={18}
						label={
							row.nested
								? `make step ${label} a step`
								: `make step ${label} a sub-step`
						}
						onPress={() => update(row.id, { nested: !row.nested })}
					/>
				) : null}
				{blank ? null : (
					<IconButton
						icon={XIcon}
						size={14}
						tint={color.muted}
						label={`remove step ${label}`}
						onPress={() => remove(row.id)}
					/>
				)}
			</View>
		)
	}

	return (
		<View className="gap-2">
			<SectionTitle>steps</SectionTitle>
			<View className="border-input bg-card overflow-hidden rounded-xl border">
				<Sortable.Grid
					columns={1}
					data={rows}
					keyExtractor={(row) => row.id}
					renderItem={({ item }) => step(item)}
					customHandle
					hapticsEnabled
					overDrag="none"
					activeItemScale={1.02}
					scrollableRef={scroller}
					onDragEnd={({ data, key }) =>
						onChange((current) => dropStep(current, data, key))
					}
				/>
				<View className="flex-row">
					<AddButton
						onPress={() => {
							const last = rows.at(-1)

							// Types into a blank last step rather than stacking another.
							if (last && !last.text.trim()) focus(last.id)
							else insertAfter(rows.length - 1, toStepRows([]))
						}}
					>
						step
					</AddButton>
					<View className="bg-border w-px" />
					<AddButton
						label="add section of steps"
						onPress={() => edit(addStepSection(rows))}
					>
						section
					</AddButton>
				</View>
			</View>
		</View>
	)
}
