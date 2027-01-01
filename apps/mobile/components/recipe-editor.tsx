import {
	blankDraft,
	changedParts,
	contentOf,
	copyNotice,
	notesTooLong,
	saveEdited,
	sortedLabel,
	worthKeeping,
	type Draft,
	type EditableRecipe,
	type StartingPoint,
} from '@cocochef/shared/recipes/editing'
import {
	isBlank,
	lineOf,
	pickedCategories,
	toRows,
} from '@cocochef/shared/recipes/ingredient-rows'
import { recipeTitleMax } from '@cocochef/shared/recipes/model'
import {
	isPastedRecipe,
	parsePastedRecipe,
} from '@cocochef/shared/recipes/paste'
import { parseSourceInput } from '@cocochef/shared/recipes/source'
import { rowsFromSteps, storedSteps } from '@cocochef/shared/recipes/step-rows'
import { useMutation } from '@tanstack/react-query'
import { Stack, useRouter } from 'expo-router'
import { useHeaderHeight, usePreventRemove } from 'expo-router/react-navigation'
import { StatusBar } from 'expo-status-bar'
import { TrashIcon } from 'phosphor-react-native'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
	Alert,
	Keyboard,
	KeyboardAvoidingView,
	TextInput,
	View,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
} from 'react-native'
import Animated, { useAnimatedRef } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { deleteRecipe } from '@/lib/recipes/server'
import { BringIn } from '~/components/bring-in'
import {
	IngredientEditor,
	LineBar,
	namelessSections,
	useIngredientRows,
} from '~/components/ingredient-editor'
import { LinkChips } from '~/components/link-chips'
import { PhotoField, type NewPhoto } from '~/components/photo-field'
import { SectionTitle } from '~/components/section-title'
import { StepEditor } from '~/components/step-editor'
import { Button, Field, Text } from '~/components/ui'
import { useRefresh } from '~/lib/kitchen'
import { useLetGo } from '~/lib/let-go'
import { color } from '~/lib/theme'
import { toast, Toaster } from '~/shims/toast'

// Everything a recipe's leaving or changing shows up in. Steps are ticked by
// where they are, so what's ticked is too.
export const useRecipeRefresh = () =>
	useRefresh('recipe', 'cooking', 'shelf', 'pantry', 'plans', 'groceries')

// The recipe written where it will be read: its name, then ingredients, steps
// and notes. Nothing is kept until save, so leaving with changes asks first.
export function RecipeEditor({
	recipe,
	title = '',
}: {
	recipe?: EditableRecipe
	// A new recipe's name, carried over from a search.
	title?: string
}) {
	const router = useRouter()
	const refresh = useRecipeRefresh()
	const letGo = useLetGo()
	const headerHeight = useHeaderHeight()
	const { bottom } = useSafeAreaInsets()
	const scroller = useAnimatedRef<Animated.ScrollView>()
	const { reveal, onScroll } = useReveal(scroller)

	const [name, setName] = useState(recipe?.title ?? title)
	const [photo, setPhoto] = useState<NewPhoto>()
	const [photoBusy, setPhotoBusy] = useState(false)
	const [source, setSource] = useState(recipe?.sourceUrl ?? '')
	const [links, setLinks] = useState(recipe?.links ?? [])
	const [notes, setNotes] = useState(recipe?.notes ?? '')
	const [steps, setSteps] = useState(() => rowsFromSteps(recipe?.steps ?? []))
	const [flagged, setFlagged] = useState(false)
	const [importing, setImporting] = useState<string>()

	const list = useIngredientRows(() =>
		toRows(recipe?.ingredients ?? [], recipe?.ingredientCategories),
	)

	const written = useMemo(() => storedSteps(steps), [steps])

	const draft: Draft = {
		title: name,
		imageUrl: photo === undefined ? undefined : (photo?.key ?? ''),
		notes,
		sourceUrl: source,
		links,
		ingredients: list.rows.map(lineOf),
		ingredientCategories: pickedCategories(
			list.rows.filter((row) => !row.heading),
		),
		steps: written,
	}

	// What it opened on: a read behind the editor must not move it.
	const [started] = useState(recipe ? draft : blankDraft)
	const changes = changedParts(draft, started, !!recipe?.imageUrl)
	const isDraft = !recipe?.finalizedAt
	const empty = list.rows.every(isBlank) && !written.length

	const allow = usePreventRemove(
		worthKeeping(changes, !!recipe),
		({ repeat }) => {
			Keyboard.dismiss()
			Alert.alert(
				'leave without saving?',
				'your changes to this recipe haven’t been saved. leaving throws them away.',
				[
					{ text: 'keep editing', style: 'cancel' },
					{
						text: 'discard changes',
						style: 'destructive',
						onPress: () => {
							allow()
							repeat()
						},
					},
				],
			)
		},
	)

	// Out of the editor with nothing left to lose, to a recipe that isn't
	// already open under it.
	const leaveTo = (id: string | undefined) => {
		allow()
		router.back()

		if (id !== undefined)
			router.push({ pathname: '/recipe/[id]', params: { id } })
	}

	const save = useMutation({
		mutationFn: async () => {
			const content = contentOf(draft)

			if (!content) throw new Error('that recipe can’t be saved yet')
			const saved = await saveEdited(recipe, content)

			await refresh().catch(() => undefined)

			return saved
		},
		onSuccess: ({ id, says }) => {
			if (says) toast(says)
			leaveTo(!isDraft && id === recipe?.id ? undefined : id)
		},
		onError: () => toast("couldn't save that — try again"),
		meta: { said: true },
	})

	const remove = useMutation({
		mutationFn: async (groceries: boolean) => {
			if (!recipe) return
			await deleteRecipe({ data: { id: recipe.id, groceries } })
			await refresh().catch(() => undefined)
		},
		onSuccess: () => {
			toast(`${name || 'that recipe'} is off your shelf`)
			allow()
			router.dismissAll()
		},
		onError: () => toast("couldn't delete that — try again"),
		meta: { said: true },
	})

	// What is being saved is what was there at the tap, so nothing changes
	// until it is.
	const leaving = save.isPending || remove.isPending

	const submit = () => {
		Keyboard.dismiss()
		const nameless = namelessSections(list.rows)
		const [first] = nameless

		if (!name.trim()) toast('give the recipe a name to finish it')
		else if (
			[source, ...links].some((link) => parseSourceInput(link) === undefined)
		)
			toast('one of the links isn’t a web address yet')
		else if (notesTooLong(notes))
			toast('notes are too long to save — shorten them to 2,000 characters')
		else if (first) {
			setFlagged(true)
			list.focus(first.id)
			toast(
				nameless.length === 1
					? 'name the marked section to save'
					: `name the ${nameless.length} marked sections to save`,
			)
		} else save.mutate()
	}

	// Fills the empty recipe, with a way back to how it was.
	const fill = (
		says: string,
		next: Partial<{
			name: string
			source: string
			notes: string
			ingredients: string[]
			steps: string[]
		}>,
	) => {
		const put = (to: typeof next) => {
			setName(to.name ?? name)
			setSource(to.source ?? source)
			setNotes(to.notes ?? notes)
			list.restart(toRows(to.ingredients ?? []))
			setSteps(rowsFromSteps(to.steps ?? []))
		}

		Keyboard.dismiss()
		put(next)
		toast(says, {
			action: { label: 'undo', onClick: () => put({ name, source, notes }) },
		})
	}

	const sortPasted = (text: string) => {
		const sorted = parsePastedRecipe(text)

		fill(sortedLabel(sorted), {
			name: sorted.title,
			notes: [notes, sorted.notes].filter(Boolean).join('\n\n'),
			ingredients: sorted.ingredients,
			steps: sorted.steps,
		})
	}

	const startFrom = (start: StartingPoint) =>
		fill(`started from ${start.title}`, {
			source: start.sourceUrl ?? '',
			ingredients: start.ingredients,
			steps: start.steps,
		})

	return (
		<KeyboardAvoidingView
			behavior="padding"
			keyboardVerticalOffset={headerHeight}
			className="bg-background flex-1"
		>
			<StatusBar style="dark" />
			<Stack.Screen
				options={{
					title: recipe ? 'edit recipe' : 'new recipe',
					headerLeft: () => (
						<Button
							quiet
							small
							disabled={leaving}
							onPress={() => router.back()}
						>
							cancel
						</Button>
					),
					headerRight: () => (
						<Button
							small
							busy={save.isPending}
							disabled={
								photoBusy ||
								remove.isPending ||
								(!changes.length && !(recipe && isDraft))
							}
							onPress={submit}
						>
							save
						</Button>
					),
				}}
			/>
			<Animated.ScrollView
				ref={scroller}
				pointerEvents={leaving ? 'none' : 'auto'}
				className="flex-1"
				contentContainerClassName="gap-8 p-4"
				contentContainerStyle={{ paddingBottom: bottom + 48 }}
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="interactive"
				onScroll={onScroll}
				scrollEventThrottle={16}
			>
				{recipe && !recipe.owned ? (
					<Text className="bg-kitchen-eggplant/10 rounded-xl px-4 py-3 text-sm font-semibold">
						{copyNotice(recipe.saved)}
					</Text>
				) : null}
				<View className="gap-3">
					<View className="flex-row items-center gap-4">
						<PhotoField
							current={recipe?.imageUrl}
							photo={photo}
							onPhoto={setPhoto}
							onBusy={setPhotoBusy}
						/>
						<TextInput
							accessibilityLabel="name"
							placeholder="name it"
							placeholderTextColor={color.muted}
							autoFocus={!recipe}
							value={name}
							multiline
							scrollEnabled={false}
							submitBehavior="blurAndSubmit"
							returnKeyType="next"
							autoCapitalize="none"
							onFocus={reveal}
							onChangeText={(text) => {
								const pasted = text.trim()

								if (empty && /^https?:\/\/\S+$/i.test(pasted) && !recipe)
									setImporting(pasted)
								else if (empty && isPastedRecipe(text)) sortPasted(text)
								else
									setName(
										text.replaceAll(/\s*\n\s*/g, ' ').slice(0, recipeTitleMax),
									)
							}}
							onSubmitEditing={() => {
								const [first] = list.rows

								if (first) list.focus(first.id)
							}}
							className="text-foreground flex-1 text-2xl font-bold tracking-tight"
						/>
					</View>
					<LinkChips
						source={source}
						links={links}
						onSource={setSource}
						onLinks={setLinks}
						onFocus={reveal}
					/>
					{isDraft && empty ? (
						<BringIn
							name={name}
							link={importing}
							onLink={setImporting}
							onImported={(imported) => {
								void refresh()
								toast(`${imported.title} is on your shelf`)

								// Notes or a photo already here aren't part of it: they stay
								// until they're saved or thrown away.
								if (worthKeeping(changes, !!recipe)) return
								leaveTo(imported.id)
							}}
							onPaste={sortPasted}
							onStart={startFrom}
						/>
					) : null}
				</View>
				<IngredientEditor
					list={list}
					title={name}
					steps={written}
					flagged={flagged}
					scroller={scroller}
					onFocus={reveal}
				/>
				<StepEditor
					rows={steps}
					onChange={setSteps}
					scroller={scroller}
					onFocus={reveal}
				/>
				<View className="gap-2">
					<SectionTitle>notes</SectionTitle>
					<Field
						multiline
						scrollEnabled={false}
						accessibilityLabel="notes"
						placeholder="less salt next time"
						value={notes}
						onChangeText={setNotes}
						onFocus={reveal}
						textAlignVertical="top"
						className="min-h-24 py-3"
					/>
				</View>
				{recipe && (recipe.owned || recipe.saved) ? (
					<Button
						quiet
						icon={TrashIcon}
						busy={remove.isPending || letGo.isPending}
						onPress={() =>
							letGo.mutate({
								recipe: { id: recipe.id, title: name },
								shared: !recipe.owned,
								onConfirm: (groceries) => remove.mutate(groceries),
							})
						}
					>
						{recipe.owned ? 'delete recipe' : 'remove from your recipes'}
					</Button>
				) : null}
			</Animated.ScrollView>
			<LineBar list={list} />
			{/* iOS draws the editor over the app, its toasts too. */}
			<Toaster />
		</KeyboardAvoidingView>
	)
}

// Scrolls the field in use clear of the keyboard and the bar over it. iOS does
// this by itself only for a list that reaches the screen's bottom.
function useReveal(
	scroller: ReturnType<typeof useAnimatedRef<Animated.ScrollView>>,
) {
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
	const offset = useRef(0)

	const reveal = useCallback(() => {
		clearTimeout(timer.current)
		// Once the keyboard and the bar have made the list shorter.
		timer.current = setTimeout(() => {
			const field = TextInput.State.currentlyFocusedInput()
			const list = scroller.current?.getNativeScrollRef()

			if (!field || !list) return

			list.measureInWindow((_listX, top, _listWidth, height) =>
				field.measureInWindow((_x, fieldTop, _width, fieldHeight) => {
					const over = fieldTop + fieldHeight + margin - (top + height)
					const by = over > 0 ? over : Math.min(0, fieldTop - margin - top)

					if (by) scroller.current?.scrollTo({ y: offset.current + by })
				}),
			)
		}, 80)
	}, [scroller])

	useEffect(() => {
		const shown = Keyboard.addListener('keyboardDidShow', reveal)

		return () => {
			clearTimeout(timer.current)
			shown.remove()
		}
	}, [reveal])

	return {
		reveal,
		onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
			offset.current = nativeEvent.contentOffset.y
		},
	}
}

const margin = 16
