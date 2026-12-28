import { recipeLinksMax } from '@cocochef/shared/recipes/model'
import {
	hostOf,
	isYouTube,
	parseSourceInput,
} from '@cocochef/shared/recipes/source'
import {
	LinkSimpleIcon,
	PencilSimpleIcon,
	PlusIcon,
	YoutubeLogoIcon,
} from 'phosphor-react-native'
import { useState } from 'react'
import { Pressable, View } from 'react-native'

import { Field, Text } from '~/components/ui'
import { color } from '~/lib/theme'

const chip =
	'border-input min-h-10 max-w-full flex-row items-center gap-1.5 rounded-md border px-3 active:opacity-60'

// What a recipe links to: the page or video it came from first, then any
// others, each a chip that opens into a field to change it.
export function LinkChips({
	source,
	links,
	onSource,
	onLinks,
	onFocus,
}: {
	source: string
	links: string[]
	onSource: (source: string) => void
	onLinks: (links: string[]) => void
	onFocus: () => void
}) {
	const [added, setAdded] = useState<number>()

	return (
		<View className="flex-row flex-wrap gap-2">
			<LinkChip
				label="original link"
				value={source}
				onChange={onSource}
				onFocus={onFocus}
			/>
			{links.map((link, index) => (
				<LinkChip
					// Links have no identity but their place in the row.
					key={index}
					label="link"
					value={link}
					startOpen={added === index}
					onChange={(next) =>
						onLinks(links.map((each, at) => (at === index ? next : each)))
					}
					onFocus={onFocus}
					// A link emptied and left goes away.
					onLeave={() => {
						setAdded(undefined)

						if (!link.trim()) onLinks(links.filter((_, at) => at !== index))
					}}
				/>
			))}
			{source.trim() && links.length < recipeLinksMax ? (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="add another link"
					onPress={() => {
						setAdded(links.length)
						onLinks([...links, ''])
					}}
					className={chip}
				>
					<PlusIcon size={12} weight="bold" color={color.muted} />
					<Text className="text-muted-foreground text-sm font-semibold">
						link
					</Text>
				</Pressable>
			) : null}
		</View>
	)
}

// It stays open while what is typed is not an address yet.
function LinkChip({
	label,
	value,
	startOpen = false,
	onChange,
	onFocus,
	onLeave,
}: {
	label: string
	value: string
	startOpen?: boolean
	onChange: (value: string) => void
	onFocus: () => void
	onLeave?: () => void
}) {
	const [open, setOpen] = useState(startOpen)
	const parsed = parseSourceInput(value)

	if (open || parsed === undefined)
		return (
			<View className="w-full gap-1.5">
				<Field
					autoFocus={open}
					accessibilityLabel={label}
					placeholder="a web page or a youtube video"
					value={value}
					onChangeText={onChange}
					onFocus={onFocus}
					onBlur={() => {
						setOpen(false)
						onLeave?.()
					}}
					keyboardType="url"
					textContentType="URL"
					autoCapitalize="none"
					autoCorrect={false}
					returnKeyType="done"
				/>
				{parsed === undefined ? (
					<Text accessibilityRole="alert" className="text-sm font-semibold">
						that doesn&apos;t look like a web address yet
					</Text>
				) : null}
			</View>
		)

	const youtube = parsed ? isYouTube(parsed) : false
	const Mark = youtube ? YoutubeLogoIcon : LinkSimpleIcon

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={parsed ? `edit ${label}` : `add ${label}`}
			onPress={() => setOpen(true)}
			className={chip}
		>
			{parsed ? (
				<Mark size={16} color={color.muted} />
			) : (
				<PlusIcon size={12} weight="bold" color={color.muted} />
			)}
			<Text
				numberOfLines={1}
				className="text-muted-foreground shrink text-sm font-semibold"
			>
				{parsed ? (youtube ? 'youtube video' : hostOf(parsed)) : label}
			</Text>
			{parsed ? <PencilSimpleIcon size={12} color={color.muted} /> : null}
		</Pressable>
	)
}
