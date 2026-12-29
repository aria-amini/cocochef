import { CaretRightIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'

// Under the list on home until a cook has one: that an agent can look around
// this kitchen, and the way to let it.
export function AskAgent() {
	return (
		<Link
			to="/settings/agent"
			className="bg-secondary text-secondary-foreground hover:bg-secondary/70 flex items-center gap-3 rounded-xl px-4 py-3 transition-colors"
		>
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="font-bold">ask Claude about your kitchen</span>
				<span className="text-sm">
					it can read your list, pantry and recipes
				</span>
			</span>
			<CaretRightIcon size={16} weight="bold" aria-hidden />
		</Link>
	)
}
