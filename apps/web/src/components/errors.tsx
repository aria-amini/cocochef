import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import * as Sentry from '@sentry/tanstackstart-react'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { Link } from '@tanstack/react-router'
import { useEffect } from 'react'

import { PageTitle } from '@/components/page'
import { PantrySprite } from '@/components/pantry-sprite'
import { Button, buttonVariants } from '@/components/ui/button'
import { codeIsStale } from '@/lib/utils/new-code'

// A missing or broken page: one food, one plain line, a way back.
function ErrorPage({
	food,
	title,
	children,
	actions,
}: {
	food: string
	title: string
	children: React.ReactNode
	actions: React.ReactNode
}) {
	return (
		<main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start gap-5 p-6 md:p-10">
			<PantrySprite look={resolveSpriteLook(food)} className="size-16" />
			<PageTitle>{title}</PageTitle>
			<p className="text-muted-foreground max-w-md">{children}</p>
			<div className="flex flex-wrap gap-3">{actions}</div>
		</main>
	)
}

export function NotFoundComponent() {
	return (
		<ErrorPage
			food="eggs"
			title="nothing on this shelf"
			actions={
				<Link to="/" className={buttonVariants()}>
					back to the kitchen
				</Link>
			}
		>
			this page isn&apos;t here. it may have moved, or the link is off by a
			letter.
		</ErrorPage>
	)
}

export function ServerErrorComponent({ error, reset }: ErrorComponentProps) {
	useEffect(() => {
		Sentry.captureException(error)
	}, [error])

	return (
		<ErrorPage
			food="broth"
			title="something boiled over"
			actions={
				<>
					<Button
						type="button"
						onClick={() => (codeIsStale() ? window.location.reload() : reset())}
					>
						try again
					</Button>
					<Link to="/" className={buttonVariants({ variant: 'outline' })}>
						back to the kitchen
					</Link>
				</>
			}
		>
			we couldn&apos;t load this page. try again, or head back and pick up where
			you left off.
		</ErrorPage>
	)
}
