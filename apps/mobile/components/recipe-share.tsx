import {
	useRecipeShare,
	visibilities,
} from '@cocochef/shared/sharing/use-recipe-share'
import { useRouter } from 'expo-router'
import { ExportIcon } from 'phosphor-react-native'
import { Pressable, Share, View } from 'react-native'
import { twMerge } from 'tailwind-merge'

import { Sheet } from '~/components/sheet'
import { Broken, Button, Loading, Text, Tick } from '~/components/ui'
import { serverUrl } from '~/lib/server'

// Who can read a recipe of yours, and its link once it's public.
export function RecipeShareSheet({
	recipeId,
	onClose,
}: {
	recipeId: string
	onClose: () => void
}) {
	const router = useRouter()
	const { profile, share, update, visibility, setVisibility, path } =
		useRecipeShare(recipeId)

	const error = profile.error ?? share.error

	return (
		<Sheet title="share recipe" onClose={onClose}>
			<Text className="text-muted-foreground text-sm">
				share the recipe without sharing your notes or cooking history.
			</Text>
			{profile.isPending || share.isPending ? (
				<Loading />
			) : error ? (
				<Broken
					error={error}
					retry={() => {
						void profile.refetch()
						void share.refetch()
					}}
				/>
			) : !profile.data ? (
				<>
					<Text>choose a public handle before publishing recipes.</Text>
					<Button
						onPress={() => {
							onClose()
							router.push('/settings')
						}}
					>
						set up my page
					</Button>
				</>
			) : (
				<>
					{visibilities.map(({ value, says }) => (
						<Pressable
							key={value}
							accessibilityRole="radio"
							accessibilityLabel={`${value}, ${says}`}
							accessibilityState={{ checked: visibility === value }}
							disabled={update.isPending}
							onPress={() => {
								if (visibility !== value) setVisibility(value)
							}}
							className={twMerge(
								'border-border flex-row items-center gap-3 rounded-xl border p-4 active:opacity-60',
								visibility === value && 'bg-kitchen-yolk/20',
							)}
						>
							<Tick on={visibility === value} />
							<View className="flex-1">
								<Text className="font-semibold">{value}</Text>
								<Text className="text-muted-foreground text-sm">{says}</Text>
							</View>
						</Pressable>
					))}
					{path ? (
						<Button
							icon={ExportIcon}
							onPress={() => void Share.share({ url: `${serverUrl}${path}` })}
						>
							send the link
						</Button>
					) : null}
				</>
			)}
		</Sheet>
	)
}
