import { createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import * as z from 'zod/mini'

import { AgentGuide } from '@/components/agent-guide'
import { PageTitle } from '@/components/page'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth/client'
import { getCurrentSession } from '@/lib/auth/session'
import { readAgentAddress, readAgentRequest } from '@/lib/mcp/server'

// Where an agent such as Claude sends the cook to let it see their kitchen:
// first to sign in (`start`), then to say yes (`request`). On its own, how to
// connect one.
export const Route = createFileRoute('/_app/settings_/agent')({
	validateSearch: z.object({
		start: z.optional(z.string().check(z.maxLength(8000))),
		request: z.optional(z.string().check(z.maxLength(8000))),
	}),
	beforeLoad: async ({ location, search }) => {
		const session = await getCurrentSession()

		if (!session || session.user.isAnonymous)
			throw redirect({
				to: '/auth/login',
				search: {
					// A guest was sent on to say yes. The request starts over for the
					// account they sign in to.
					redirect: search.request
						? `/settings/agent?${new URLSearchParams({ start: search.request })}`
						: location.href,
				},
			})
	},
	loaderDeps: ({ search }) => ({ request: search.request }),
	loader: async ({ deps }) => ({
		asking: deps.request
			? await readAgentRequest({ data: { request: deps.request } })
			: null,
		address: await readAgentAddress(),
	}),
	head: () => ({ meta: [{ title: 'connect an agent · cocochef' }] }),
	component: Agent,
})

function Agent() {
	const { start, request } = Route.useSearch()
	const { asking, address } = Route.useLoaderData()

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6 md:p-10">
			<PageTitle>connect an agent</PageTitle>
			{start ? (
				<StartAgain start={start} />
			) : request && asking ? (
				<Approve request={request} {...asking} />
			) : !request ? (
				<AgentGuide address={address} />
			) : (
				<p>this link ran out. connect from your agent again.</p>
			)}
		</main>
	)
}

// Signed in now, the agent's request starts over and finds the cook here.
function StartAgain({ start }: { start: string }) {
	useEffect(() => {
		const query = new URLSearchParams(start)

		const asksAgain = query.get('prompt')?.split(' ').includes('consent')

		// The old signature, and any wish about how to sign in: left in, it would
		// send the cook straight back here.
		for (const name of [
			'sig',
			'exp',
			'ba_param',
			'ba_iat',
			'max_age',
			'prompt',
		])
			query.delete(name)

		if (asksAgain) query.set('prompt', 'consent')
		window.location.replace(`/api/auth/oauth2/authorize?${query}`)
	}, [start])

	return <p className="text-muted-foreground">one moment…</p>
}

function Approve({
	request,
	name,
	goesTo,
	site,
}: {
	request: string
	name: string
	goesTo: string
	site: string | null
}) {
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string>()

	const decide = async (accept: boolean) => {
		setBusy(true)
		setError(undefined)

		const answer = await authClient
			.$fetch<{ url: string }>('/oauth2/consent', {
				method: 'POST',
				body: { accept, oauth_query: request },
			})
			.catch(() => null)

		if (answer?.data?.url) window.location.assign(answer.data.url)
		else {
			setBusy(false)
			setError('that didn’t work. connect from your agent again.')
		}
	}

	return (
		<>
			<p>
				an app calling itself <strong>{name}</strong>
				{site ? ` (${site})` : ''} wants to look around your kitchen. your
				answer goes to <strong className="wrap-anywhere">{goesTo}</strong>.
			</p>
			<ul className="bg-card border-border divide-border divide-y rounded-xl border">
				{[
					'see your recipes and what you’re cooking',
					'see what’s in your pantry',
					'see your grocery list',
				].map((can) => (
					<li key={can} className="px-4 py-3">
						{can}
					</li>
				))}
			</ul>
			<p className="text-muted-foreground text-sm">
				it can’t change anything or see your email. you can disconnect it in
				settings. if you didn’t ask for this, say no.
			</p>
			{error ? (
				<p role="alert" className="text-sm font-semibold">
					{error}
				</p>
			) : null}
			<div className="flex gap-3">
				<Button size="lg" disabled={busy} onClick={() => void decide(true)}>
					let it look
				</Button>
				<Button
					size="lg"
					variant="outline"
					disabled={busy}
					onClick={() => void decide(false)}
				>
					no
				</Button>
			</div>
		</>
	)
}
