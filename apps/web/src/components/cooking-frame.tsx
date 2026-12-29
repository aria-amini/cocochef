import { XIcon } from '@phosphor-icons/react'
import { useCanGoBack, useRouter } from '@tanstack/react-router'

import { useStayAwake } from '@/lib/use-stay-awake'

// The stove, over the whole screen: no tabs and no search, only how far along it
// is, a way out, and the button that ends it. The screen stays lit, since hands
// are full.
export function CookingFrame({
	place,
	done,
	total,
	under,
	footer,
	children,
}: {
	// Where in it the cook is: "2 of 5 steps".
	place: string
	done: number
	total: number
	// What sits under the band and stays there.
	under?: React.ReactNode
	footer: React.ReactNode
	children: React.ReactNode
}) {
	const router = useRouter()
	const canGoBack = useCanGoBack()

	useStayAwake()

	const filled: React.CSSProperties & Record<`--${string}`, string> = {
		'--done': `${total ? (done / total) * 100 : 0}%`,
	}

	return (
		<main className="flex min-h-dvh flex-col">
			<header className="bg-background sticky top-0 z-20">
				<div className="bg-foreground text-background pt-notch">
					<div className="mx-auto flex min-h-16 max-w-5xl items-center gap-2 pr-6 pl-3">
						<button
							type="button"
							aria-label="leave cooking"
							onClick={() => {
								// Back to where it was opened from.
								if (canGoBack) router.history.back()
								else void router.navigate({ to: '/' })
							}}
							className="grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-current/10"
						>
							<XIcon size={20} weight="bold" aria-hidden />
						</button>
						<h1 className="flex-1 text-2xl">cooking</h1>
						<p
							aria-live="polite"
							className="text-base font-semibold tabular-nums"
						>
							{place}
						</p>
					</div>
				</div>
				<div aria-hidden className="bg-foreground/10 h-1.5">
					<div
						className="bg-kitchen-tomato h-full w-(--done) transition-all duration-300 motion-reduce:transition-none"
						style={filled}
					/>
				</div>
				{under}
			</header>
			<div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 pt-5 pb-8">
				{children}
			</div>
			<footer className="bg-background border-border pb-safe sticky bottom-0 z-10 border-t">
				<div className="mx-auto flex max-w-2xl flex-col gap-2 px-6 py-3">
					{footer}
				</div>
			</footer>
		</main>
	)
}
