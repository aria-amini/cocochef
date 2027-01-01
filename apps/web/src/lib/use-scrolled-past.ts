import { useEffect, useState } from 'react'

// Whether something has gone off the top of the screen, under what floats there.
export function useScrolledPast(element: HTMLElement | null) {
	const [past, setPast] = useState(false)

	useEffect(() => {
		if (!element) return

		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry) return
				const edge = entry.rootBounds?.top ?? 0

				setPast(!entry.isIntersecting && entry.boundingClientRect.top < edge)
			},
			{ rootMargin: '-110px 0px 0px' },
		)

		observer.observe(element)

		return () => observer.disconnect()
	}, [element])

	return past
}
