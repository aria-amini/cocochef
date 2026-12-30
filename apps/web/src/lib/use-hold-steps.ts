import { useLayoutEffect, useRef } from 'react'

// Keeps a recipe's steps where they are on the screen as `gone` takes away
// something above them, so the next one is still under the finger. Browsers do
// this themselves, but for Safari.
export function useHoldSteps(gone: boolean) {
	const before = useRef<{ gone: boolean; top: number }>(undefined)

	useLayoutEffect(() => {
		const steps = document.getElementById('steps')

		if (!steps) return

		const top = steps.getBoundingClientRect().top + window.scrollY
		const was = before.current

		before.current = { gone, top }

		if (
			was &&
			was.gone !== gone &&
			// Scrolled down to them, not reading what's above.
			window.scrollY > 0 &&
			!CSS.supports('overflow-anchor', 'auto')
		)
			window.scrollBy({ top: top - was.top, behavior: 'instant' })
	})
}
