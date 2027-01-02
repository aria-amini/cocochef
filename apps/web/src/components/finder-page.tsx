import type { Search } from '@cocochef/shared/discover/use-dinner-picks'
import type { FinderFilters } from '@cocochef/shared/discover/use-finder'
import { MagnifyingGlassIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { PhoneAccount } from '@/components/account-menu'
import { AppName } from '@/components/app-name'
import { InTopBar, useHomeTarget } from '@/components/app-nav'
import { PageFrame } from '@/components/page-frame'
import { RecipeSearch } from '@/components/recipe-finder'
import { Button } from '@/components/ui/button'
import type { popularRecipes } from '@/lib/discover/server'
import { entryMemory, useEntryState } from '@/lib/use-entry-state'
import { cn } from '@/lib/utils/ui'

// The search over the page at each point in history: whether it was open, its
// words, and its filters.
const keptSearching = entryMemory<boolean>()

const keptWords = entryMemory<string>()

const keptFilters = entryMemory<FinderFilters>()

// A page under the box to find any recipe in: home and recipes. Whatever is
// asked for, by words or by a tap in the page, opens in one dialog over it.
export function FinderPage({
	q,
	popular,
	busy = false,
	onClose,
	children,
}: {
	// A search asked for by the page's address.
	q?: string | undefined
	// What it opens on, when the page has read it already.
	popular?: Awaited<ReturnType<typeof popularRecipes>> | undefined
	// Finding a recipe isn't what's next: on a phone, the box is only its glass.
	busy?: boolean
	onClose?: (() => void) | undefined
	// Handed what opens a search over it.
	children: (browse: (search: Search) => void) => React.ReactNode
}) {
	const input = useRef<HTMLInputElement>(null)
	const home = useHomeTarget()

	const [searching, setSearching] = useEntryState(
		keptSearching,
		q !== undefined,
	)

	const [words, setWords] = useEntryState(keptWords, q ?? '')

	const [filters, setFilters] = useEntryState<FinderFilters>(keptFilters, {
		picks: {},
	})

	// Come back to, a search leaves the keyboard down.
	const [focus, setFocus] = useState(words === '')

	const ask = ({ words: asked, filters: next }: Search, typing = false) => {
		setFocus(typing)
		setWords(asked)
		setFilters(next)
		setSearching(true)
	}

	const search = () => {
		// Drawn at once, so the keyboard comes up with the tap that asked: a phone
		// won't raise it for a script a moment later.
		flushSync(() => ask({ words: '', filters: { picks: {} } }, true))
		input.current?.focus()
	}

	return (
		<>
			<PageFrame
				wide
				head={
					<>
						{/* Wide, the header has the name and the account. */}
						<div className="flex min-h-14 items-start justify-between md:hidden">
							<Link
								{...home}
								aria-label="cocochef"
								className="font-heading rounded-md text-3xl font-extrabold tracking-tight"
							>
								<AppName big />
							</Link>
							<div className="flex items-start gap-1">
								{busy ? (
									<Button
										variant="frame"
										size="icon"
										aria-label="find a recipe"
										onClick={search}
									>
										<MagnifyingGlassIcon
											weight="bold"
											aria-hidden
											className="size-6"
										/>
									</Button>
								) : null}
								<PhoneAccount />
							</div>
						</div>
						<InTopBar>
							<button
								type="button"
								aria-label="find a recipe"
								onClick={search}
								className={cn(
									'bg-card text-muted-foreground flex min-h-14 w-full items-center gap-2.5 rounded-xl px-4 text-left text-lg md:h-12 md:min-h-0',
									busy && 'max-md:hidden',
								)}
							>
								<MagnifyingGlassIcon
									size={20}
									weight="bold"
									aria-hidden
									className="text-foreground shrink-0"
								/>
								<span className="truncate">search any recipe</span>
							</button>
						</InTopBar>
					</>
				}
			>
				{children((search) => ask(search))}
			</PageFrame>
			<RecipeSearch
				open={searching}
				onDismiss={() => {
					setSearching(false)

					onClose?.()
				}}
				inputRef={input}
				search={{
					words,
					onWords: setWords,
					filters,
					onFilters: setFilters,
					popular,
					focus,
					onLeave: () => setFocus(false),
				}}
			/>
		</>
	)
}
