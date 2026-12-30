import type { Sorting } from '@cocochef/shared/groceries/use-grocery-list'

import { cn } from '@/lib/utils/ui'

// The two ways to sort, as the recipe page's steps are: words with a line
// under the one showing.
export function SortSwitch({
	sorting,
	onSort,
}: {
	sorting: Sorting
	onSort: (sorting: Sorting) => void
}) {
	const option = (value: Sorting, label: string) => (
		<button
			type="button"
			aria-pressed={sorting === value}
			onClick={() => onSort(value)}
			className={cn(
				'-mb-px inline-flex min-h-9 items-center border-b-2 text-sm font-semibold transition-colors',
				sorting === value
					? 'border-foreground text-foreground font-bold'
					: 'text-muted-foreground hover:text-foreground border-transparent',
			)}
		>
			{label}
		</button>
	)

	return (
		<fieldset className="flex items-center justify-center gap-6">
			<legend className="sr-only">sort by</legend>
			{option('aisle', 'by aisle')}
			{option('recipe', 'by recipe')}
		</fieldset>
	)
}
