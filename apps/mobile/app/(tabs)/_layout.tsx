import { Tabs } from 'expo-router'
import {
	BookOpenIcon,
	HouseIcon,
	JarLabelIcon,
	ShoppingCartIcon,
	type Icon,
} from 'phosphor-react-native'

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

	return (
		<Tabs
			screenOptions={{
				headerStyle: { backgroundColor: color.frame },
				headerTintColor: color.frameInk,
				headerShadowVisible: false,
				headerTitleStyle: { fontSize: 18, fontWeight: '700' },
				sceneStyle: { backgroundColor: color.background },
				tabBarStyle: {
					backgroundColor: color.card,
					borderTopColor: color.border,
				},
				tabBarActiveTintColor: color.ink,
				tabBarInactiveTintColor: color.muted,
				tabBarBadgeStyle: { backgroundColor: color.yolk, color: color.ink },
			}}
		>
			<Tabs.Screen
				name="index"
				options={{ title: 'home', tabBarIcon: icon(HouseIcon) }}
			/>
			<Tabs.Screen
				name="recipes"
				options={{ title: 'recipes', tabBarIcon: icon(BookOpenIcon) }}
			/>
			<Tabs.Screen
				name="groceries"
				options={{
					title: 'groceries',
					tabBarIcon: icon(ShoppingCartIcon),
					...(waiting ? { tabBarBadge: waiting } : {}),
				}}
			/>
			<Tabs.Screen
				name="pantry"
				options={{ title: 'pantry', tabBarIcon: icon(JarLabelIcon) }}
			/>
		</Tabs>
	)
}
