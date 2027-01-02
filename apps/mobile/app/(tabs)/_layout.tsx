import { Tabs } from 'expo-router'
import {
	CookingPotIcon,
	HouseIcon,
	JarLabelIcon,
	ShoppingCartIcon,
	type Icon,
} from 'phosphor-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppName, TabName } from '~/components/app-name'
import { useGroceries } from '~/lib/kitchen'
import { color } from '~/lib/theme'

const icon = (Mark: Icon) =>
	function TabIcon({ focused, size }: { focused: boolean; size: number }) {
		return (
			<Mark
				color={focused ? color.ink : color.muted}
				weight={focused ? 'fill' : 'regular'}
				size={size}
			/>
		)
	}

export default function TabsLayout() {
	const waiting =
		useGroceries().data?.filter((item) => !item.checkedAt).length ?? 0

	const { bottom } = useSafeAreaInsets()

	return (
		<Tabs
			screenOptions={{
				headerStyle: { backgroundColor: color.frame },
				headerTintColor: color.frameInk,
				headerShadowVisible: false,
				headerTitle: '',
				sceneStyle: { backgroundColor: color.background },
				tabBarStyle: {
					backgroundColor: color.background,
					borderTopColor: color.border,
					// Room for the one that's open to be lit all round.
					height: 60 + Math.max(bottom, 4),
					paddingTop: 4,
					paddingBottom: Math.max(bottom, 4),
					paddingHorizontal: 2,
				},
				tabBarItemStyle: {
					borderRadius: 16,
					marginHorizontal: 2,
					overflow: 'hidden',
				},
				tabBarLabelStyle: { fontFamily: 'Figtree_600SemiBold', fontSize: 12 },
				tabBarActiveBackgroundColor: color.yolkTint,
				tabBarActiveTintColor: color.ink,
				tabBarInactiveTintColor: color.muted,
				tabBarBadgeStyle: {
					backgroundColor: color.secondary,
					color: color.eggplant,
					fontFamily: 'Figtree_700Bold',
					fontSize: 12,
				},
			}}
		>
			<Tabs.Screen
				name="index"
				options={{
					title: 'home',
					headerLeft: () => <AppName />,
					tabBarIcon: icon(HouseIcon),
				}}
			/>
			<Tabs.Screen
				name="recipes"
				options={{
					title: 'recipes',
					headerLeft: () => <AppName />,
					tabBarIcon: icon(CookingPotIcon),
				}}
			/>
			<Tabs.Screen
				name="groceries"
				options={{
					title: 'groceries',
					headerLeft: () => <TabName>groceries</TabName>,
					tabBarIcon: icon(ShoppingCartIcon),
					...(waiting ? { tabBarBadge: waiting } : {}),
				}}
			/>
			<Tabs.Screen
				name="pantry"
				options={{
					title: 'pantry',
					headerLeft: () => <TabName>pantry</TabName>,
					tabBarIcon: icon(JarLabelIcon),
				}}
			/>
		</Tabs>
	)
}
