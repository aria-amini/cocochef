import { useGroceryQueue } from '@cocochef/shared/groceries/use-grocery-queue'

import { AccountMenu } from '@/components/account-menu'
import { AppNav, useTabBar } from '@/components/app-nav'
import { AskAgent } from '@/components/ask-agent'
import { KeepRecipeDialog } from '@/components/keep-recipe-dialog'
import { NavigationProgress } from '@/components/navigation-progress'
import { BarAccount } from '@/components/page'
import { RecipeActionsProvider } from '@/components/recipe-actions'
import { useNoteCook } from '@/lib/auth/guest'
import { cn } from '@/lib/utils/ui'

// The header, tab bar and the one recipe box around a page, so a shared
// recipe sits in the same app as the shelf.
export function AppChrome({ children }: { children: React.ReactNode }) {
	const tabBar = useTabBar()

	useGroceryQueue()
	useNoteCook()

	return (
		<RecipeActionsProvider>
			<div
				className={cn(
					'bg-background text-foreground flex min-h-dvh flex-col md:pb-0',
					tabBar === 'bar' && 'pb-tabbar',
					tabBar === 'bar-own-fab' && 'pb-tabbar-fab',
				)}
			>
				<NavigationProgress />
				<AppNav />
				<BarAccount value={<AccountMenu />}>
					<div className="flex min-w-0 flex-1 flex-col">{children}</div>
				</BarAccount>
				<AskAgent />
				<KeepRecipeDialog />
			</div>
		</RecipeActionsProvider>
	)
}
