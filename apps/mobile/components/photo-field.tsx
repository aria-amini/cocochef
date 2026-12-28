import { useMutation } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { ImageSquareIcon, PencilSimpleIcon } from 'phosphor-react-native'
import { ActivityIndicator, Pressable, View } from 'react-native'

import { getRecipePhotoUploadUrl } from '@/lib/s3'
import { showMenu } from '~/components/menu'
import { Text } from '~/components/ui'
import { pickPhoto, uploadPhoto } from '~/lib/photo'
import { photoUrl } from '~/lib/server'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

// A photo picked here: where it is kept, and the copy on this phone to show.
// `null` took the photo away.
export type NewPhoto = { key: string; uri: string } | null

// Shows the recipe's photo until another is picked. It is sent as it's
// picked; the recipe takes it on save.
export function PhotoField({
	current,
	photo,
	onPhoto,
	onBusy,
}: {
	current: string | null | undefined
	photo: NewPhoto | undefined
	onPhoto: (photo: NewPhoto) => void
	onBusy: (busy: boolean) => void
}) {
	const shown =
		photo === undefined
			? current
				? photoUrl(current, 400)
				: undefined
			: photo?.uri

	const send = useMutation({
		mutationFn: async (from: 'camera' | 'library') => {
			const picked = await pickPhoto(from)

			if (!picked) return
			onBusy(true)
			const { key, url } = await getRecipePhotoUploadUrl()
			await uploadPhoto(picked, url)
			onPhoto({ key, uri: picked.uri })
		},
		onError: () => toast("couldn't upload that photo — try again"),
		onSettled: () => onBusy(false),
		meta: { said: true },
	})

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={shown ? 'change the photo' : 'add a photo'}
			accessibilityState={{ busy: send.isPending }}
			disabled={send.isPending}
			onPress={() =>
				showMenu([
					{ label: 'take a photo', onPress: () => send.mutate('camera') },
					{ label: 'choose a photo', onPress: () => send.mutate('library') },
					...(shown
						? [
								{
									label: 'remove the photo',
									danger: true,
									onPress: () => onPhoto(null),
								},
							]
						: []),
				])
			}
			className="active:opacity-60"
		>
			<View
				className={`border-input bg-card size-24 items-center justify-center overflow-hidden rounded-xl border ${shown ? '' : 'border-dashed'}`}
			>
				{shown ? (
					<Image
						source={shown}
						style={{ width: '100%', height: '100%' }}
						contentFit="cover"
						accessible={false}
					/>
				) : send.isPending ? null : (
					<>
						<ImageSquareIcon size={28} weight="duotone" color={color.muted} />
						<Text className="text-muted-foreground text-xs font-semibold">
							add photo
						</Text>
					</>
				)}
				{send.isPending ? (
					<View className="bg-background/60 absolute inset-0 items-center justify-center">
						<ActivityIndicator color={color.ink} />
					</View>
				) : null}
			</View>
			{shown ? (
				<View className="bg-card border-border absolute -right-1.5 -bottom-1.5 size-7 items-center justify-center rounded-full border">
					<PencilSimpleIcon size={13} weight="bold" color={color.ink} />
				</View>
			) : null}
		</Pressable>
	)
}
