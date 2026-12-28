import { useCallback, useEffect, useRef } from 'react'

// Whether what asked is still on screen, for an answer that comes late.
export function useMounted() {
	const mounted = useRef(true)

	useEffect(() => {
		mounted.current = true

		return () => {
			mounted.current = false
		}
	}, [])

	return useCallback(() => mounted.current, [])
}
