import { cookHeader } from '@cocochef/shared/utils/cook-header'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest, setResponseStatus } from '@tanstack/react-start/server'

import { getAuth } from './config'

type Session = Awaited<
	ReturnType<ReturnType<typeof getAuth>['api']['getSession']>
>

const sessions = new WeakMap<Request, Promise<Session>>()

// The session behind this request, looked up once however many times a
// handler asks. Server code calls this, not getCurrentSession: calling a
// server function from inside another runs its whole middleware stack again.
export const readSession = createServerOnlyFn(() => {
	const request = getRequest()
	const known = sessions.get(request)

	if (known) return known

	const session = getAuth().api.getSession({ headers: request.headers })
	sessions.set(request, session)

	return session
})

// The same, but from the request's token alone, for the phone app's API. Any
// cookie is ignored here, and by whatever asks for the session after this.
export const readTokenSession = createServerOnlyFn(() => {
	const request = getRequest()
	const headers = new Headers(request.headers)
	headers.delete('cookie')

	const session = getAuth().api.getSession({ headers })
	sessions.set(request, session)

	return session
})

// The cook an agent's request is for (src/lib/mcp). It has no session: only
// the tools it is given run, and each asks who the cook is below.
const agentsCooks = new WeakMap<Request, string>()

export const actFor = createServerOnlyFn((userId: string) => {
	agentsCooks.set(getRequest(), userId)
})

// For the browser and route loaders, which reach the session over the network.
export const getCurrentSession = createServerFn({ method: 'GET' }).handler(() =>
	readSession(),
)

// The signed-in account, if any, or the guest's.
export const getAccountId = createServerOnlyFn(async () => {
	const agentsCook = agentsCooks.get(getRequest())

	if (agentsCook) return agentsCook

	const session = await readSession()

	return session ? session.user.id : null
})

// The same, but null for a guest: for what costs money, stores files or goes out
// under the cook's name, which take an account made with an email or Google.
export const getMemberId = createServerOnlyFn(async () => {
	const agentsCook = agentsCooks.get(getRequest())

	if (agentsCook) return agentsCook

	const session = await readSession()

	return session && !session.user.isAnonymous ? session.user.id : null
})

// Who is looking: the account's id, or a stable stand-in for a visitor with
// no session, so public recipes can be read without creating an account.
export const getViewerId = createServerOnlyFn(async () => {
	return (await getAccountId()) ?? 'visitor'
})

// Who a change says made it, when another cook may have signed in since.
const changeMadeBy = createServerOnlyFn(() =>
	getRequest().headers.get(cookHeader),
)

// Said by the answer's status: of an error, the website gets only the message.
const answerSignedOut = createServerOnlyFn(() => setResponseStatus(401))

// For anything that saves: recipes, the pantry, the grocery list, cooking.
export async function requireAccountId(action: string) {
	const accountId = await getAccountId()
	const madeBy = changeMadeBy()

	if (!accountId || (madeBy && madeBy !== accountId)) {
		answerSignedOut()
		throw new Error(`sign in to ${action}`)
	}

	return accountId
}
