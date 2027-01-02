import { useOnlineRecipes } from '@cocochef/shared/discover/use-online-recipes'
import { linkFrom } from '@cocochef/shared/import/link'
import { useRecipeImport } from '@cocochef/shared/import/use-recipe-import'
import type { StartingPoint } from '@cocochef/shared/recipes/editing'
import { useSettled } from '@cocochef/shared/utils/use-settled'
import {
	ClipboardTextIcon,
	LinkSimpleIcon,
	MagnifyingGlassIcon,
} from 'phosphor-react-native'
import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'

import { getRecipe } from '@/lib/recipes/server'
import { Finder } from '~/components/finder'
import { Sheet } from '~/components/sheet'
import { Button, Field, Text } from '~/components/ui'
import { useRefresh } from '~/lib/kitchen'
import { useMounted } from '~/lib/mounted'
import { color } from '~/lib/theme'

type Way = 'link' | 'paste' | 'find'

// A name this short says nothing about the dish yet.
const nameMin = 3

// The ways to fill an empty recipe: a link, pasted text, or one found online
// by the name typed so far.
export function BringIn({
	name,
	link,
	onLink,
	onImported,
	onPaste,
	onStart,
}: {
	name: string
	// A link pasted into the name, which opens the import holding it.
	link: string | undefined
	onLink: (link: string | undefined) => void
	onImported: (recipe: { id: string; title: string }) => void
	onPaste: (text: string) => void
	onStart: (start: StartingPoint) => void
}) {
	const [way, setWay] = useState<Way>()
	const named = name.trim()
	const settled = useSettled(named, named)

	const online = useOnlineRecipes(
		settled.length >= nameMin ? settled : undefined,
	)

	const found = online.results.some(
		(recipe) => recipe.siteName && !recipe.draft,
	)

	const close = () => {
		setWay(undefined)
		onLink(undefined)
	}

	return (
		<>
			<View className="flex-row flex-wrap gap-2">
				<Button
					quiet
					small
					icon={LinkSimpleIcon}
					onPress={() => setWay('link')}
				>
					import from a link
				</Button>
				<Button
					quiet
					small
					icon={ClipboardTextIcon}
					onPress={() => setWay('paste')}
				>
					paste a recipe
				</Button>
				{named === settled && found ? (
					<Button
						quiet
						small
						icon={MagnifyingGlassIcon}
						onPress={() => setWay('find')}
					>
						start from one like it
					</Button>
				) : null}
			</View>
			{way === 'link' || link !== undefined ? (
				<ImportSheet
					initial={link ?? ''}
					onClose={close}
					onImported={(recipe) => {
						// Gone before the screen under it changes.
						close()
						onImported(recipe)
					}}
				/>
			) : null}
			{way === 'paste' ? (
				<PasteSheet
					onClose={close}
					onAdd={(text) => {
						const url = linkFrom(text)

						setWay(undefined)

						if (url) onLink(url)
						else onPaste(text)
					}}
				/>
			) : null}
			{way === 'find' ? (
				<FindSheet
					named={named}
					onClose={close}
					onPaste={(text) => {
						close()
						onPaste(text)
					}}
					onStart={(start) => {
						close()
						onStart(start)
					}}
				/>
			) : null}
		</>
	)
}

function FindSheet({
	named,
	onClose,
	onPaste,
	onStart,
}: {
	named: string
	onClose: () => void
	onPaste: (text: string) => void
	onStart: (start: StartingPoint) => void
}) {
	const mounted = useMounted()

	return (
		<Sheet title="start from a recipe" onClose={onClose} scrolls={false}>
			<Finder
				initial={named}
				onPaste={onPaste}
				onUse={async ({ id, url }) => {
					const recipe = await getRecipe({ data: { id } })

					// Closed while it was read, it must not write over what came after.
					if (!mounted()) return

					if (!recipe) throw new Error("couldn't read this recipe")
					onStart({
						title: recipe.title,
						sourceUrl: recipe.sourceUrl ?? url,
						ingredients: recipe.ingredients,
						steps: recipe.steps,
					})
				}}
			/>
		</Sheet>
	)
}

// A recipe's link: it is fetched, put on the shelf and opened.
function ImportSheet({
	initial,
	onClose,
	onImported,
}: {
	initial: string
	onClose: () => void
	onImported: (recipe: { id: string; title: string }) => void
}) {
	const [value, setValue] = useState(initial)
	const [invalid, setInvalid] = useState(false)
	const imported = useRecipeImport(onImported)
	const refresh = useRefresh('shelf', 'recipe')
	const busy = imported.saving !== undefined

	const submit = () => {
		const url = linkFrom(value)

		setInvalid(!url)

		// It lands on the shelf even when this sheet is closed before it does.
		if (url) void imported.save(url, { keep: true }).then(refresh)
	}

	const error = invalid
		? 'that doesn’t look like a link — copy it from the address bar'
		: imported.error

	return (
		<Sheet
			title="import a recipe"
			onClose={onClose}
			foot={
				<Button busy={busy} disabled={!value.trim()} onPress={submit}>
					import
				</Button>
			}
		>
			<Field
				autoFocus
				accessibilityLabel="recipe link"
				placeholder="https://…"
				value={value}
				editable={!busy}
				onChangeText={(next) => {
					setValue(next)
					setInvalid(false)
					imported.clearError()
				}}
				onSubmitEditing={submit}
				keyboardType="url"
				textContentType="URL"
				autoCapitalize="none"
				autoCorrect={false}
				clearButtonMode="while-editing"
				returnKeyType="go"
				maxLength={2000}
			/>
			{busy ? (
				<View className="flex-row items-center gap-2">
					<ActivityIndicator color={color.muted} />
					<Text className="text-muted-foreground flex-1 text-sm">
						grabbing the page — some sites make us knock twice
					</Text>
				</View>
			) : error ? (
				<Text accessibilityRole="alert" className="text-sm font-semibold">
					{error}
				</Text>
			) : (
				<Text className="text-muted-foreground text-sm">
					works with most recipe sites.
				</Text>
			)}
		</Sheet>
	)
}

function PasteSheet({
	onClose,
	onAdd,
}: {
	onClose: () => void
	onAdd: (text: string) => void
}) {
	const [text, setText] = useState('')

	return (
		<Sheet
			title="paste a recipe"
			onClose={onClose}
			foot={
				<Button disabled={!text.trim()} onPress={() => onAdd(text)}>
					add recipe
				</Button>
			}
		>
			<Text className="text-muted-foreground text-sm">
				paste the recipe below and we’ll sort its ingredients and steps.
			</Text>
			<Field
				autoFocus
				multiline
				accessibilityLabel="recipe text"
				placeholder="paste your recipe here"
				value={text}
				onChangeText={setText}
				textAlignVertical="top"
				className="min-h-64 py-3"
			/>
		</Sheet>
	)
}
