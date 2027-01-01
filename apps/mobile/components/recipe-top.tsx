import { useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { ArrowLeftIcon } from 'phosphor-react-native'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { twMerge } from 'tailwind-merge'

import { AccountButton } from '~/components/account-button'
import { IconButton } from '~/components/ui'
import { color } from '~/lib/theme'

// How much of the page the buttons at its top cover, under the notch.
export const recipeTopHeight = 56

// The way back from a recipe, and what can be done with it across from that.
// Over its photo they float, each on a chip of its own; over anything else they
// are a bar of paper.
export function RecipeTop({
	over = false,
	children,
}: {
	over?: boolean
	children?: ReactNode
}) {
	const router = useRouter()
	const { top } = useSafeAreaInsets()
	const chip = over && 'bg-background rounded-full shadow-md'

	return (
		<>
			<StatusBar style={over ? 'light' : 'dark'} />
			<View
				pointerEvents="box-none"
				className={twMerge(
					'absolute inset-x-0 top-0 flex-row items-center justify-between px-4',
					!over && 'bg-background border-border border-b',
				)}
				style={{ paddingTop: top, height: top + recipeTopHeight }}
			>
				<View className={twMerge(chip)}>
					<IconButton
						icon={ArrowLeftIcon}
						label="back"
						onPress={() =>
							router.canGoBack() ? router.back() : router.replace('/')
						}
					/>
				</View>
				<View className={twMerge('flex-row items-center', chip)}>
					{children}
					<AccountButton tint={color.ink} className="" />
				</View>
			</View>
		</>
	)
}
