import { useRecipeTransfer } from '@cocochef/shared/recipes/use-transfer'
import { handleFrom } from '@cocochef/shared/sharing/handle'
import { galleryKey } from '@cocochef/shared/sharing/use-publishing'
import { useAvatarUrl } from '@cocochef/shared/use-avatar-url'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as WebBrowser from 'expo-web-browser'
import {
	ArrowSquareOutIcon,
	CameraIcon,
	DownloadSimpleIcon,
	ExportIcon,
	PencilSimpleIcon,
	SignOutIcon,
	UploadSimpleIcon,
	type Icon,
} from 'phosphor-react-native'
import { useState, type ReactNode } from 'react'
import {
	ActivityIndicator,
	Alert,
	Linking,
	Pressable,
	ScrollView,
	Share,
	View,
} from 'react-native'

import { getAvatarUploadUrl } from '@/lib/s3'
import { getMySharingProfile, updateSharingProfile } from '@/lib/sharing/server'
import { Avatar } from '~/components/avatar'
import { showMenu } from '~/components/menu'
import {
	Broken,
	Button,
	Field,
	IconButton,
	Loading,
	Text,
} from '~/components/ui'
import { updateAccount } from '~/lib/auth'
import { keepFile, pickRecipeFile } from '~/lib/files'
import { useAccount, useRefresh } from '~/lib/kitchen'
import { pickPhoto, uploadPhoto } from '~/lib/photo'
import { serverUrl } from '~/lib/server'
import { useSession } from '~/lib/session'
import { color } from '~/lib/theme'
import { toast } from '~/shims/toast'

type Account = NonNullable<ReturnType<typeof useAccount>['data']>

type Profile = Awaited<ReturnType<typeof getMySharingProfile>>

const host = serverUrl.replace(/^https?:\/\//, '')

export default function Settings() {
	const account = useAccount()
	const { signOut } = useSession()

	if (account.isPending) return <Loading />

	return (
		<ScrollView
			automaticallyAdjustKeyboardInsets
			keyboardShouldPersistTaps="handled"
			contentContainerClassName="gap-8 px-6 pt-6 pb-12"
		>
			{account.data ? (
				<>
					<You account={account.data} />
					<PublicProfile account={account.data} />
				</>
			) : (
				<Broken
					error={account.error ?? new Error("couldn't load your account")}
					retry={() => void account.refetch()}
				/>
			)}
			<RecipeFiles />
			<Group
				title="agents"
				hint="opens the website, where you may need to sign in again."
			>
				<Row
					icon={ArrowSquareOutIcon}
					onPress={() =>
						void WebBrowser.openBrowserAsync(`${serverUrl}/settings`)
					}
				>
					connect Claude or another agent
				</Row>
			</Group>
			<Group>
				<Row
					icon={SignOutIcon}
					onPress={() =>
						Alert.alert('sign out of cocochef?', undefined, [
							{ text: 'cancel', style: 'cancel' },
							{
								text: 'sign out',
								style: 'destructive',
								onPress: () => void signOut(),
							},
						])
					}
				>
					sign out
				</Row>
			</Group>
			<Text className="text-muted-foreground text-sm">
				food photos from{' '}
				<Text
					accessibilityRole="link"
					className="text-muted-foreground text-sm underline"
					onPress={() => void Linking.openURL('https://www.themealdb.com')}
				>
					TheMealDB
				</Text>
			</Text>
		</ScrollView>
	)
}

const Group = ({
	title,
	hint,
	children,
}: {
	title?: string
	hint?: string
	children: ReactNode
}) => (
	<View className="gap-2">
		{title ? (
			<Text accessibilityRole="header" className="px-1 text-sm font-bold">
				{title}
			</Text>
		) : null}
		<View className="border-border bg-card overflow-hidden rounded-xl border">
			{children}
		</View>
		{hint ? (
			<Text className="text-muted-foreground px-1 text-sm">{hint}</Text>
		) : null}
	</View>
)

const Row = ({
	icon: Mark,
	disabled = false,
	onPress,
	children,
}: {
	icon: Icon
	disabled?: boolean
	onPress: () => void
	children: string
}) => (
	<Pressable
		accessibilityRole="button"
		accessibilityState={{ disabled }}
		disabled={disabled}
		onPress={onPress}
		className="border-border min-h-13 flex-row items-center border-b px-4 active:opacity-60 disabled:opacity-50"
	>
		<Text className="flex-1 font-semibold">{children}</Text>
		<Mark size={18} weight="bold" color={color.muted} />
	</Pressable>
)

// All of your recipes out as a file, and a file back in.
function RecipeFiles() {
	const { busy, result, exportAll, importFile } = useRecipeTransfer(keepFile)

	const pick = async () => {
		try {
			const file = await pickRecipeFile()

			if (file) await importFile(file)
		} catch {
			toast("couldn't open that file — try again")
		}
	}

	return (
		<Group
			title="recipe files"
			hint="a file of all your recipes, to bring into another account. cooking history stays behind."
		>
			<Row
				icon={DownloadSimpleIcon}
				disabled={!!busy}
				onPress={() => void exportAll()}
			>
				{busy === 'export' ? 'exporting…' : 'export all recipes'}
			</Row>
			<Row
				icon={UploadSimpleIcon}
				disabled={!!busy}
				onPress={() => void pick()}
			>
				{busy === 'import' ? 'importing…' : 'import recipes'}
			</Row>
			{result ? (
				<Text
					accessibilityRole={result.failed ? 'alert' : 'text'}
					className={`px-4 py-3 text-sm ${result.failed ? 'font-semibold' : ''}`}
				>
					{result.text}
				</Text>
			) : null}
		</Group>
	)
}

// The cook's photo and name, each changed by a tap.
function You({ account }: { account: Account }) {
	const { token } = useSession()
	const refresh = useRefresh('account')
	const [name, setName] = useState<string>()

	const update = useMutation({
		mutationFn: async (change: { name?: string; image?: string }) => {
			if (!token) return
			await updateAccount(token, change)
			await refresh()
		},
		onSuccess: (_, change) => {
			// A new photo leaves a name still being typed.
			if (change.name !== undefined) setName(undefined)
		},
	})

	const photo = useMutation({
		mutationFn: async (from: 'camera' | 'library') => {
			const picked = await pickPhoto(from, { square: true })

			if (!picked) return
			const key = `avatars/${account.id}-${crypto.randomUUID()}`
			const { url } = await getAvatarUploadUrl({ data: { key } })

			await uploadPhoto(picked, url)
			await update.mutateAsync({ image: key })
		},
		onError: () => toast("couldn't upload that photo — try again"),
		meta: { said: true },
	})

	const saveName = () => {
		const next = name?.trim()

		if (!next || next === account.name) setName(undefined)
		else update.mutate({ name: next })
	}

	return (
		<View className="flex-row items-center gap-4">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="change your photo"
				accessibilityState={{ busy: photo.isPending }}
				disabled={photo.isPending}
				onPress={() =>
					showMenu([
						{ label: 'take a photo', onPress: () => photo.mutate('camera') },
						{ label: 'choose a photo', onPress: () => photo.mutate('library') },
					])
				}
				className="active:opacity-60"
			>
				<Avatar
					src={useAvatarUrl(account.image)}
					size={64}
					className="rounded-xl"
				/>
				<View className="bg-card border-border absolute -right-1.5 -bottom-1.5 size-8 items-center justify-center rounded-full border">
					{photo.isPending ? (
						<ActivityIndicator size="small" color={color.ink} />
					) : (
						<CameraIcon size={15} weight="bold" color={color.ink} />
					)}
				</View>
			</Pressable>
			<View className="flex-1">
				{name === undefined ? (
					<View className="flex-row items-center">
						<Text numberOfLines={1} className="shrink text-xl font-bold">
							{account.name}
						</Text>
						<IconButton
							icon={PencilSimpleIcon}
							size={16}
							label="edit name"
							onPress={() => setName(account.name)}
						/>
					</View>
				) : (
					<Field
						autoFocus
						accessibilityLabel="your name"
						value={name}
						editable={!update.isPending}
						onChangeText={setName}
						onSubmitEditing={saveName}
						onBlur={saveName}
						returnKeyType="done"
						maxLength={80}
					/>
				)}
				<Text numberOfLines={1} className="text-muted-foreground text-sm">
					{account.email}
				</Text>
			</View>
		</View>
	)
}

// Your gallery: whose it is, where it lives, and what to change about it.
function PublicProfile({ account }: { account: Account }) {
	const queries = useQueryClient()
	const [editing, setEditing] = useState(false)

	// The key the recipe's share sheet reads, where the signed-in cook is 'me'.
	const key = ['sharing-profile', 'me']

	const profile = useQuery({
		queryKey: key,
		queryFn: () => getMySharingProfile(),
	})

	if (profile.isPending)
		return (
			<Group title="your gallery">
				<Loading />
			</Group>
		)

	if (profile.isError)
		return (
			<Group title="your gallery">
				<Broken error={profile.error} retry={() => void profile.refetch()} />
			</Group>
		)

	const { data } = profile

	return (
		<Group
			title="your gallery"
			hint={
				data?.isPublic
					? 'only recipes you publish show in your gallery. drafts, notes and cooking history stay private.'
					: 'your gallery goes live once you publish a recipe. drafts, notes and cooking history stay private.'
			}
		>
			{!data || editing ? (
				<ProfileForm
					profile={data}
					accountName={account.name}
					onCancel={data ? () => setEditing(false) : undefined}
					onSaved={() => {
						setEditing(false)
						void queries.invalidateQueries({ queryKey: key })
						// Each recipe's link has the handle in it.
						void queries.resetQueries({ queryKey: ['recipe-share'] })
						void queries.resetQueries({ queryKey: galleryKey })
					}}
				/>
			) : (
				<>
					<View className="border-border min-h-16 flex-row items-center border-b pr-1 pl-4">
						<View className="flex-1">
							<Text numberOfLines={1} className="font-bold">
								{data.displayName}
							</Text>
							<Text
								numberOfLines={1}
								className="text-muted-foreground text-sm font-semibold"
							>
								{host}/{data.handle}
							</Text>
						</View>
						<IconButton
							icon={PencilSimpleIcon}
							size={18}
							label="edit your gallery"
							onPress={() => setEditing(true)}
						/>
					</View>
					{data.isPublic ? (
						<>
							<Row
								icon={ArrowSquareOutIcon}
								onPress={() =>
									void WebBrowser.openBrowserAsync(
										`${serverUrl}/${data.handle}`,
									)
								}
							>
								view your gallery
							</Row>
							<Row
								icon={ExportIcon}
								onPress={() =>
									void Share.share({ url: `${serverUrl}/${data.handle}` })
								}
							>
								send its link
							</Row>
						</>
					) : null}
				</>
			)}
		</Group>
	)
}

function ProfileForm({
	profile,
	accountName,
	onCancel,
	onSaved,
}: {
	profile: Profile
	accountName: string
	onCancel: (() => void) | undefined
	onSaved: () => void
}) {
	const [handle, setHandle] = useState(
		profile?.handle ?? handleFrom(accountName),
	)

	const [displayName, setDisplayName] = useState(
		profile?.displayName ?? accountName,
	)

	const update = useMutation({
		mutationFn: () => updateSharingProfile({ data: { handle, displayName } }),
		onSuccess: () => {
			toast('profile saved')
			onSaved()
		},
		meta: { said: true },
	})

	const unchanged =
		handle === profile?.handle && displayName === profile.displayName

	const label = 'text-sm font-semibold'

	return (
		<View className="gap-3 p-4">
			<Text className={label}>name on your gallery</Text>
			<Field
				accessibilityLabel="name on your gallery"
				value={displayName}
				editable={!update.isPending}
				onChangeText={setDisplayName}
				maxLength={80}
			/>
			<Text className={label}>your link</Text>
			<Field
				accessibilityLabel="your link"
				value={handle}
				editable={!update.isPending}
				onChangeText={(text) => setHandle(text.toLowerCase())}
				autoCapitalize="none"
				autoCorrect={false}
				spellCheck={false}
				maxLength={40}
			/>
			<Text className="text-muted-foreground text-sm">
				{host}/{handle || '…'}
				{profile ? ' · changing it changes your recipe links' : ''}
			</Text>
			{update.error ? (
				<Text accessibilityRole="alert" className={label}>
					{update.error.message}
				</Text>
			) : null}
			<View className="flex-row justify-end gap-2">
				{onCancel ? (
					<Button quiet onPress={onCancel}>
						cancel
					</Button>
				) : null}
				<Button
					busy={update.isPending}
					disabled={unchanged || handle.length < 3 || !displayName.trim()}
					onPress={() => update.mutate()}
				>
					{profile ? 'save' : 'set up my gallery'}
				</Button>
			</View>
		</View>
	)
}
