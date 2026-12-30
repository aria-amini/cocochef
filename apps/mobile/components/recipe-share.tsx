import { useRecipeShare } from '@cocochef/shared/sharing/use-recipe-share'
import { ExportIcon } from 'phosphor-react-native'
import { Share } from 'react-native'

import { Sheet } from '~/components/sheet'
import { Broken, Button, Loading, Text } from '~/components/ui'
import { serverUrl } from '~/lib/server'

// Sharing a recipe of the cook's own: in their gallery, with a link.
export function RecipeShareSheet({
	recipeId,
	onClose,
}: {
	recipeId: string
	onClose: () => void
}) {
	const { share, update, listed, gallery, publish, unpublish } =
		useRecipeShare(recipeId)

	const send = async () => {
		// A failure is said below.
		const path = await publish().catch(() => undefined)

		if (path) await Share.share({ url: `${serverUrl}${path}` })
	}

	return (
		<Sheet title="share recipe" onClose={onClose}>
			<Text className="text-muted-foreground text-sm">
				anyone can read what's in your gallery. your notes and cooking history
				stay private.
			</Text>
			{share.isPending || (!listed && gallery.isLoading) ? (
				<Loading />
			) : share.error ? (
				<Broken error={share.error} retry={() => void share.refetch()} />
			) : !listed && gallery.error ? (
				<Broken error={gallery.error} retry={() => void gallery.refetch()} />
			) : (
				<>
					{!listed && gallery.data ? (
						<Text>
							it shows under the name{' '}
							<Text className="font-bold">{gallery.data.displayName}</Text>, in
							your gallery at{' '}
							<Text className="font-bold">/{gallery.data.handle}</Text>. you can
							change both in settings.
						</Text>
					) : null}
					<Button
						icon={ExportIcon}
						busy={update.isPending || (!listed && gallery.isFetching)}
						onPress={() => void send()}
					>
						{listed ? 'send its link' : 'add to gallery and send link'}
					</Button>
					{listed ? (
						<Button
							disabled={update.isPending}
							onPress={() => void unpublish().catch(() => undefined)}
						>
							make private
						</Button>
					) : null}
					{update.error ? <Text>{update.error.message}</Text> : null}
				</>
			)}
		</Sheet>
	)
}
