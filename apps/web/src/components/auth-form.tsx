import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { GoogleAuthButton } from '@/components/google-auth-button'
import { PageTitle } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authClient } from '@/lib/auth/client'

// Sign-in and sign-up share the front door: Minne, the house cat, on blue, over
// the way in on a phone and beside it on a wide screen. The email form opens
// where its button was.
export function AuthShell({
	title,
	intro,
	redirect = '/',
	children,
	footer,
}: {
	title: string
	intro: string
	// Where to go once signed in.
	redirect?: string | undefined
	children: React.ReactNode
	footer: React.ReactNode
}) {
	const [byEmail, setByEmail] = useState(false)
	const isGuest = authClient.useSession().data?.user.isAnonymous

	return (
		<main className="flex min-h-dvh flex-col md:flex-row">
			<div className="bg-frame pt-notch grid shrink-0 place-items-center md:flex-1">
				<img
					src="/cat.webp"
					alt=""
					width={800}
					height={843}
					className="my-6 h-auto w-68 md:w-3/5 md:max-w-lg"
				/>
			</div>
			<div className="flex flex-1 justify-center p-6 pb-10 md:items-center">
				<div className="flex w-full max-w-sm flex-col gap-4">
					<div className="mb-2 flex flex-col gap-1">
						<PageTitle>{title}</PageTitle>
						<p className="text-muted-foreground text-lg">
							{isGuest ? "what you've made here comes with you" : intro}
						</p>
					</div>
					<GoogleAuthButton
						fallbackRedirect={redirect}
						variant="default"
						size="lg"
						className="w-full"
					/>
					<div className="text-muted-foreground flex items-center gap-3 text-sm">
						<span className="bg-border h-px flex-1" />
						or
						<span className="bg-border h-px flex-1" />
					</div>
					{byEmail ? (
						children
					) : (
						<Button
							type="button"
							variant="outline"
							size="lg"
							className="w-full"
							onClick={() => setByEmail(true)}
						>
							continue with email
						</Button>
					)}
					<p className="mt-2 text-center">{footer}</p>
					<p className="text-center">
						<Link to="/" className="font-semibold underline">
							keep going without one
						</Link>
					</p>
				</div>
			</div>
		</main>
	)
}

// A field with its name above it, so the name stays once something is typed.
export function AuthField({
	label,
	...props
}: { label: string } & React.ComponentProps<typeof Input>) {
	return (
		<label className="flex flex-col gap-1.5 text-sm font-semibold">
			{label}
			<Input {...props} />
		</label>
	)
}
