import type { ShelfRecipe } from '@cocochef/shared/recipes/shelf'
import {
	type Picks,
	usePublishing,
} from '@cocochef/shared/sharing/use-publishing'
import { useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { ExportIcon } from 'phosphor-react-native'
import { useState } from 'react'
import { Alert, Pressable, Share, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { RecipePicture } from '~/components/recipe-picture'
import { Sheet } from '~/components/sheet'
import { Button, Text, Tick } from '~/components/ui'
import { useRefresh } from '~/lib/kitchen'
import { serverUrl } from '~/lib/server'
import { toast } from '~/shims/toast'

// Your recipes as a list to tick: the ticked ones are in your gallery.
export function ShareRecipes({
	recipes,
	onClose,
}: {
	recipes: readonly ShelfRecipe[]
	onClose: () => void
}) {
	const router = useRouter()
	const refresh = useRefresh('shelf')
	const [picks, setPicks] = useState<Picks>({})

	const {
		handle,
		name,
		unnamed,
		readName,
		isPublic,
		listed,
		all,
		live,
		blocked,
		changed,
		ask,
		toggle,
		toggleAll,
		save,
	} = usePublishing({
		recipes,
		picks,
		onPick: setPicks,
		onSaved: async (at, count) => {
			await refresh().catch(() => undefined)
			onClose()

			if (count)
				toast(`${count} in your gallery`, {
					action: {
						label: 'view',
						onClick: () =>
							void WebBrowser.openBrowserAsync(`${serverUrl}/${at}`),
					},
				})
			else toast('all your recipes are private')
		},
	})

	// Either way has a catch for others, so both are asked about. Going back
	// keeps the ticks, to leave some out.
	const confirm = () =>
		Alert.alert(`${ask.title}?`, ask.says, [
			{ text: 'go back', style: 'cancel' },
			{ text: ask.button, onPress: () => save.mutate() },
		])

	return (
		<Sheet
			title="share recipes"
			onClose={onClose}
			foot={
				<View className="flex-row items-center gap-3">
					<Text className="flex-1 text-sm font-semibold tabular-nums">
						{save.isError
							? "couldn't save — try again"
							: `${listed} of ${recipes.length} public`}
					</Text>
					<Button
						busy={save.isPending}
						disabled={blocked}
						onPress={() => (changed ? confirm() : onClose())}
					>
						{changed ? 'save' : 'done'}
					</Button>
				</View>
			}
		>
			<Text className="text-muted-foreground">
				anyone can read the ones you tick
				{handle ? (
					<>
						, in your gallery at{' '}
						<Text className="font-semibold">/{handle}</Text>
						{name ? (
							<>
								{' '}
								under the name <Text className="font-semibold">{name}</Text>
							</>
						) : null}
						{' · '}
						<Text
							accessibilityRole="link"
							className="text-muted-foreground underline"
							onPress={() => {
								onClose()
								router.push('/settings')
							}}
						>
							change
						</Text>
					</>
				) : null}
			</Text>
			{unnamed === 'failed' ? (
				<Button quiet onPress={readName}>
					couldn&apos;t load your gallery — try again
				</Button>
			) : null}
			<View className="flex-row flex-wrap gap-2">
				{/* It has an address to send once a recipe is in it. */}
				{handle && live ? (
					<Button
						quiet
						small
						icon={ExportIcon}
						onPress={() => void Share.share({ url: `${serverUrl}/${handle}` })}
					>
						share my gallery
					</Button>
				) : null}
				<Button quiet small disabled={save.isPending} onPress={toggleAll}>
					{all ? 'clear all' : 'select all'}
				</Button>
			</View>
			<View accessibilityLabel="recipes to share">
				{recipes.map((recipe, at) => {
					const shared = isPublic(recipe)

					return (
						<Pressable
							key={recipe.id}
							accessibilityRole="checkbox"
							accessibilityLabel={recipe.title}
							accessibilityState={{
								checked: shared,
								disabled: save.isPending,
							}}
							disabled={save.isPending}
							onPress={() => toggle(recipe)}
							className={twMerge(
								'border-border min-h-13 flex-row items-center gap-3 py-1 active:opacity-60',
								at > 0 && 'border-t',
							)}
						>
							<Tick on={shared} />
							<RecipePicture
								id={recipe.id}
								title={recipe.title}
								imageUrl={recipe.imageUrl}
								glyph={18}
								className="size-8 rounded-md"
							/>
							<Text numberOfLines={1} className="flex-1 font-semibold">
								{recipe.title.toLowerCase()}
							</Text>
							<Text className="text-muted-foreground text-sm">
								{shared ? 'public' : 'private'}
							</Text>
						</Pressable>
					)
				})}
			</View>
		</Sheet>
	)
}
