import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { authClient } from '@/lib/auth/client'

import { plansKey } from '../cooking/use-plans'
import { groceryCountKey } from './added'
import { groceryChanges, kitchenChanged } from './in-turn'

// Around every page: sends what was changed with no signal once there is one,
// even if the app was closed between, and then reads the kitchen again.
export function useGroceryQueue() {
	const client = useQueryClient()
	const session = authClient.useSession().data

	useEffect(
		() =>
			groceryChanges.onRecovered(() => {
				kitchenChanged()

				for (const queryKey of [
					['groceries'],
					['pantry'],
					groceryCountKey,
					plansKey,
				])
					void client.invalidateQueries({ queryKey })

				// Home's dinners go by what's in the kitchen.
				void client.invalidateQueries({
					queryKey: ['dinner-rows'],
					exact: true,
				})
			}),
		[client],
	)

	useEffect(() => {
		// Signed in anew, the same cook's are taken up again.
		if (session) groceryChanges.open(session.user.id)
	}, [session])

	// The phone app says by itself when it's opened again.
	useEffect(() => {
		if (typeof document === 'undefined') return

		const wake = () => {
			if (document.visibilityState === 'visible') groceryChanges.retry()
		}

		window.addEventListener('online', wake)
		document.addEventListener('visibilitychange', wake)

		return () => {
			window.removeEventListener('online', wake)
			document.removeEventListener('visibilitychange', wake)
		}
	}, [])
}
