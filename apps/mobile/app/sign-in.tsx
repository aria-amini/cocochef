import { Image } from 'expo-image'
import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import cat from '~/assets/cat.webp'
import { Button, Text } from '~/components/ui'
import { useSession } from '~/lib/session'

// The front door: Minne, the house cat, on blue, over the way in.
export default function SignIn() {
	const { signIn } = useSession()
	const { top, bottom } = useSafeAreaInsets()
	const [code, setCode] = useState<string>()
	const [error, setError] = useState<string>()
	const [busy, setBusy] = useState(false)

	const start = async () => {
		setBusy(true)
		setError(undefined)

		try {
			await signIn(setCode)
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : 'try again')
		} finally {
			setBusy(false)
			setCode(undefined)
		}
	}

	return (
		<ScrollView
			className="bg-background flex-1"
			bounces={false}
			contentContainerStyle={{ paddingBottom: bottom + 24 }}
		>
			<StatusBar style="light" />
			<View className="bg-frame items-center" style={{ paddingTop: top }}>
				<Image
					source={cat}
					style={{ width: 272, height: 287, marginVertical: 24 }}
					contentFit="contain"
					accessible={false}
				/>
			</View>
			<View className="gap-6 p-6">
				<View className="gap-1.5">
					<Text
						accessibilityRole="header"
						className="text-3xl font-bold tracking-tight"
					>
						cocochef
					</Text>
					<Text className="text-muted-foreground text-lg">
						cook what you already have
					</Text>
				</View>
				{code ? (
					<View className="gap-1.5">
						<Text className="text-muted-foreground">
							say yes to this code in the browser:
						</Text>
						<Text selectable className="font-mono text-3xl font-bold">
							{code}
						</Text>
					</View>
				) : null}
				{error ? (
					<Text accessibilityRole="alert" className="text-sm font-semibold">
						{error}
					</Text>
				) : null}
				<Button busy={busy} onPress={() => void start()}>
					sign in
				</Button>
			</View>
		</ScrollView>
	)
}
