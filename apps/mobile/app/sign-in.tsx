import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { Button, Text } from '~/components/ui'
import { useSession } from '~/lib/session'

export default function SignIn() {
	const { signIn } = useSession()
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
		<SafeAreaView className="bg-background flex-1 justify-center gap-6 p-6">
			{/* On paper, not the blue the other screens open with. */}
			<StatusBar style="dark" />
			<View className="gap-1.5">
				<Text
					accessibilityRole="header"
					className="text-3xl font-bold tracking-tight"
				>
					cocochef
				</Text>
				<Text className="text-muted-foreground">
					your recipes, your list and what&apos;s home.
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
		</SafeAreaView>
	)
}
