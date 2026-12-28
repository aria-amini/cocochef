import { pastedStepLines } from '@cocochef/shared/recipes/paste'
import {
	dropStep,
	isSub,
	stepLabels,
	toStepRows,
	type StepRow,
} from '@cocochef/shared/recipes/step-rows'
import { TextIndentIcon, TextOutdentIcon, XIcon } from 'phosphor-react-native'
import { useState } from 'react'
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

// One step per row, in the order you cook. Return starts the next step, an
// empty step backs out, and a pasted list splits into rows. A row can be
// indented into a sub-step of the one above, and a step moved by its dots
// takes its sub-steps along.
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
	const numbered = stepLabels(rows)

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
						// Only the first and last say what goes there.
						index === 0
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
						if (!text.includes('\n')) {
							update(row.id, { text })

							return
						}

						const [first, ...rest] = pastedStepLines(text)

						update(row.id, { text: first?.text ?? '' })

						if (rest.length) insertAfter(index, toStepRows(rest))
					}}
					onKeyPress={({ nativeEvent }) => {
						if (nativeEvent.key !== 'Backspace' || row.text || !index) return
						const above = rows[index - 1]

						if (above) moveTo({ id: above.id, at: above.text.length })
						remove(row.id)
					}}
					onSubmitEditing={() => {
						if (!blank)
							insertAfter(index, toStepRows([{ text: '', nested: row.nested }]))
					}}
					onFocus={() => {
						setInUse(row.id)
						onFocus()
					}}
					onBlur={() => {
						setInUse((current) => (current === row.id ? undefined : current))

						// A step left blank goes when the cook moves on.
						onChange((current) =>
							current.length > 1 &&
							!isNext(row.id) &&
							current.some((each) => each.id === row.id && !each.text.trim())
								? current.filter((each) => each.id !== row.id)
								: current,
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
			</View>
		</View>
	)
}
