import { vi } from 'vite-plus/test'

export type MockSession = {
	user: {
		id: string
		name: string
		email: string
		image?: string | null
		isAnonymous?: boolean
	}
	session: { id: string; token: string }
}

const authState = vi.hoisted<{
	session: MockSession | null
	sessionError: Error | null
	sessionPending: boolean
}>(() => ({
	session: null,
	sessionError: null,
	sessionPending: false,
}))

const authMocks = vi.hoisted(() => ({
	signInEmail: vi.fn(async () => ({ error: null })),
	signUpEmail: vi.fn(async () => ({ error: null })),
	// Resolves with an error so the Google flow never navigates the test page.
	signInSocial: vi.fn(async () => ({
		data: null,
		error: { message: 'stubbed' },
	})),
	startGuest: vi.fn(async () => undefined),
	refetchSession: vi.fn(),
	updateUser: vi.fn(async () => ({ error: null })),
}))

export function getAuthMocks() {
	return authMocks
}

export function setMockSession(session: MockSession | null) {
	authState.session = session
	authState.sessionError = null
	authState.sessionPending = false
}

export function setMockSessionPending() {
	authState.sessionPending = true
}

export function setMockSessionError(error: Error) {
	authState.sessionError = error
}

// Tests never reach storage: an avatar key resolves to itself.
vi.mock('@cocochef/shared/use-avatar-url', () => ({
	useAvatarUrl: (image: string | null | undefined) => image ?? undefined,
}))

vi.mock('@/lib/auth/client', () => ({
	authClient: {
		useSession: () => ({
			data: authState.session,
			isPending: authState.sessionPending,
			error: authState.sessionError,
			refetch: authMocks.refetchSession,
		}),
		getSession: async () => ({ data: authState.session, error: null }),
		signIn: {
			email: authMocks.signInEmail,
			social: authMocks.signInSocial,
		},
		signUp: {
			email: authMocks.signUpEmail,
		},
		requestPasswordReset: vi.fn(),
		resetPassword: vi.fn(),
		signOut: vi.fn(async () => ({ error: null })),
		updateUser: authMocks.updateUser,
	},
}))

vi.mock('@/lib/auth/guest', async (actual) => ({
	...(await actual<typeof import('@/lib/auth/guest')>()),
	startGuest: authMocks.startGuest,
}))

vi.mock('@/lib/auth/functions', async (actual) => ({
	...(await actual<typeof import('@/lib/auth/functions')>()),
	redirectAuthenticatedUsers: () => undefined,
}))

vi.mock('@/lib/auth/session', () => ({
	getCurrentSession: () => Promise.resolve(authState.session),
	readSession: () => Promise.resolve(authState.session),
	getAccountId: () => {
		const user = authState.session?.user

		return Promise.resolve(user ? user.id : null)
	},
	getMemberId: () => {
		const user = authState.session?.user

		return Promise.resolve(user && !user.isAnonymous ? user.id : null)
	},
	requireAccountId: (action: string) => {
		const user = authState.session?.user

		return user
			? Promise.resolve(user.id)
			: Promise.reject(new Error(`sign in to ${action}`))
	},
}))

vi.mock('@/routes/__root', async () => {
	const React = await import('react')

	const { Outlet, createRootRouteWithContext } =
		await import('@tanstack/react-router')

	return {
		Route: createRootRouteWithContext()({
			component: () => React.createElement(Outlet),
		}),
	}
})

// Suggestions and groupings come from the mock sources with nothing in the
// pantry: no server round trip, and the same answers every run.
vi.mock('@/lib/assistant/server', async () => {
	const { mockSuggestions } =
		await import('@cocochef/shared/assistant/suggestions')

	const { mockRegroup } = await import('@cocochef/shared/assistant/regroup')

	const { mockSectionLines, mockSectionName } =
		await import('@cocochef/shared/assistant/suggestions')

	const { mockAmounts } = await import('@cocochef/shared/assistant/amounts')

	return {
		suggestIngredientSections: ({
			data,
		}: {
			data: Parameters<typeof mockSuggestions>[0]
		}) => Promise.resolve({ sections: mockSuggestions(data) }),
		regroupIngredients: ({
			data,
		}: {
			data: Parameters<typeof mockRegroup>[0]
		}) => Promise.resolve(mockRegroup(data)),
		suggestSectionLines: ({
			data,
		}: {
			data: Parameters<typeof mockSectionLines>[0]
		}) => Promise.resolve({ lines: mockSectionLines(data) }),
		suggestSectionName: ({
			data,
		}: {
			data: Parameters<typeof mockSectionName>[0]
		}) => Promise.resolve({ name: mockSectionName(data) }),
		suggestAmounts: ({ data }: { data: Parameters<typeof mockAmounts>[0] }) =>
			Promise.resolve(mockAmounts(data)),
	}
})
