import { createServerFn } from '@tanstack/react-start'

import { serverEnv as env } from '@/env.server'
import { readSession } from '@/lib/auth/session'

import { isAdmin } from './access'
import { countEverything } from './counts'

// Null for anyone else, so the page can't be told from one that isn't there.
// It goes by the account's id: an email proves nothing here, as signing up
// with one doesn't confirm it.
export const getAdminCounts = createServerFn({ method: 'GET' }).handler(
	async () => {
		const session = await readSession()

		return isAdmin(session?.user.id, env.ADMIN_USER_ID)
			? countEverything()
			: null
	},
)
