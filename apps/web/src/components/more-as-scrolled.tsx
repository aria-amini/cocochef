// The end of a list that goes on: in sight, it asks for more.
export function MoreAsScrolled({ onMore }: { onMore: () => void }) {
	// Watched anew after each lot, so an end still in view asks for the next.
	const watch = (node: HTMLDivElement | null) => {
		if (!node) return

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) onMore()
			},
			{ rootMargin: '400px 0px' },
		)

		observer.observe(node)

		return () => observer.disconnect()
	}

	return (
		<div
			ref={watch}
			aria-hidden
			className="text-muted-foreground px-4 pb-4 text-sm font-semibold"
		>
			more recipes…
		</div>
	)
}
