import { createFileRoute, redirect } from '@tanstack/react-router'
import { useState } from 'react'
import * as z from 'zod/mini'

import { PageTitle } from '@/components/page'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth/client'
import { getCurrentSession } from '@/lib/auth/session'

// Where the phone app sends the cook to sign it in. They sign in here as they
// always do, then say yes to the code the phone is showing.
export const Route = createFileRoute('/_app/settings_/phone')({
	validateSearch: z.object({
		user_code: z.optional(z.string().check(z.maxLength(20))),
	}),
	beforeLoad: async ({ location }) => {
		const session = await getCurrentSession()

		// A guest's kitchen is this browser's alone.
		if (!session || session.user.isAnonymous)
			throw redirect({
				to: '/auth/login',
				search: { redirect: location.href },
			})
	},
	head: () => ({ meta: [{ title: 'sign in your phone · cocochef' }] }),
	component: Device,
})

function Device() {
	const { user_code: code } = Route.useSearch()

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6 md:p-10">
			<PageTitle>sign in your phone</PageTitle>
			{code ? (
				<Approve key={code} code={code} />
			) : (
				<p>open cocochef on your phone and press sign in to start.</p>
			)}
		</main>
	)
}

function Approve({ code }: { code: string }) {
	const [state, setState] = useState<'asking' | 'busy' | 'done' | 'denied'>(
		'asking',
	)

	const [error, setError] = useState<string>()

	const decide = async (yes: boolean) => {
		setState('busy')
		setError(undefined)

		try {
			// Looking the code up ties it to this account, which approving needs.
			const claimed = await authClient.device({ query: { user_code: code } })

			const result = claimed.error
				? claimed
				: yes
					? await authClient.device.approve({ userCode: code })
					: await authClient.device.deny({ userCode: code })

			if (result.error) throw new Error('refused')
			setState(yes ? 'done' : 'denied')
		} catch {
			setState('asking')
			setError('that didn’t work. press sign in on your phone again.')
		}
	}

	if (state === 'done')
		return <output>that&apos;s a yes. go back to the app to finish.</output>

	if (state === 'denied') return <output>that phone stays out.</output>

	return (
		<>
			<p>
				your phone should be showing this code. if it isn&apos;t, or you
				didn&apos;t ask to sign in, say no.
			</p>
			<p className="font-mono text-3xl font-bold">{code}</p>
			{error ? (
				<p role="alert" className="text-sm font-semibold">
					{error}
				</p>
			) : null}
			<div className="flex gap-3">
				<Button
					size="lg"
					disabled={state === 'busy'}
					onClick={() => void decide(true)}
				>
					sign it in
				</Button>
				<Button
					size="lg"
					variant="outline"
					disabled={state === 'busy'}
					onClick={() => void decide(false)}
				>
					no
				</Button>
			</div>
		</>
	)
}
