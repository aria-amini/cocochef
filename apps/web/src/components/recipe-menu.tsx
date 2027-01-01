import { Menu } from '@base-ui/react/menu'
import { DotsThreeIcon, type Icon } from '@phosphor-icons/react'

import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

export type RecipeMenuItem = {
	key: string
	label: string
	icon: Icon
	onSelect: () => void
	disabled?: boolean | undefined
	// Set off from those above it by a line.
	apart?: boolean
}

// What can be done to a recipe, folded behind one quiet "⋯" across from the
// way back, so the bar that stays while the page scrolls carries no words.
// The grocery list folds its own changes the same way.
export function RecipeMenu({
	items,
	label = 'recipe options',
	mark: Mark = DotsThreeIcon,
	size = 'size-11',
	onFrame = false,
	trigger,
}: {
	items: readonly RecipeMenuItem[]
	label?: string
	// The trigger's mark: "⋯" unless the menu is a row's own.
	mark?: Icon
	size?: 'size-11' | 'size-10'
	// On the blue at the top of a page.
	onFrame?: boolean
	// Words in place of the mark, when choosing from the menu is the action.
	trigger?: string
}) {
	if (!items.length) return null

	return (
		<Menu.Root>
			<Menu.Trigger
				aria-label={label}
				className={cn(
					trigger
						? buttonVariants({ size: 'sm' })
						: onFrame
							? buttonVariants({ variant: 'frame', size: 'icon' })
							: 'text-muted-foreground hover:bg-muted/60 hover:text-foreground data-popup-open:bg-muted/60 grid shrink-0 place-items-center rounded-md transition-colors',
					!trigger && size,
				)}
			>
				{trigger ?? (
					<Mark
						size={Mark === DotsThreeIcon ? 22 : 16}
						weight="bold"
						aria-hidden
					/>
				)}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner className="z-50" align="end" sideOffset={6}>
					<Menu.Popup className="floating bg-background flex w-52 flex-col overflow-hidden py-1 outline-none">
						{items.map(
							({ key, label, icon: ItemMark, onSelect, disabled, apart }) => (
								<Menu.Item
									key={key}
									disabled={disabled}
									onClick={onSelect}
									className={cn(
										'data-highlighted:bg-kitchen-yolk/40 flex min-h-11 w-full cursor-default items-center gap-2.5 px-3 text-sm font-semibold outline-none select-none data-disabled:opacity-50',
										apart && 'border-border border-t',
									)}
								>
									<ItemMark size={16} weight="bold" aria-hidden />
									<span className="min-w-0 truncate">{label}</span>
								</Menu.Item>
							),
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	)
}
