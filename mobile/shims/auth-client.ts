import { useSession } from '~/lib/session'

// Stands in for `@/lib/auth/client` in code shared with the website, which
// only asks whether someone is signed in. Every screen that asks is behind
// sign-in here.
export const authClient = {
	useSession() {
		const { token } = useSession()

		return {
			data: token ? { user: { id: 'me' } } : null,
			isPending: token === undefined,
		}
	},
}
