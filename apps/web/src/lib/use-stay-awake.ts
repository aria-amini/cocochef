import { useEffect } from 'react'

// Keeps the screen lit while it's mounted and on, where the browser can. The browser
// lets go whenever the page is out of sight, so it's asked again on the way
// back.
export function useStayAwake(on = true) {
	useEffect(() => {
		if (!on || !('wakeLock' in navigator)) return

		let lock: WakeLockSentinel | undefined
		let over = false

		const ask = async () => {
			if (document.visibilityState !== 'visible') return

			try {
				const next = await navigator.wakeLock.request('screen')

				if (over) void next.release()
				else lock = next
			} catch {
				// Refused, as on low battery: the screen dims as it always does.
			}
		}

		void ask()
		document.addEventListener('visibilitychange', ask)

		return () => {
			over = true
			document.removeEventListener('visibilitychange', ask)
			void lock?.release()
		}
	}, [on])
}
