import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { FieldError } from '@/components/recipe-form'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from '@/components/ui/dialog'
import {
	getMyGroceryShare,
	shareGroceries,
	stopSharingGroceries,
} from '@/lib/groceries/server'

const shareKey = ['grocery-share']

const openedFormat = new Intl.DateTimeFormat('en', {
	month: 'short',
	day: 'numeric',
	hour: 'numeric',
	minute: '2-digit',
})

// Sending the list to someone: one read-only link, copied as often as it's
// wanted. Stopping kills it for good; sharing again makes a new one, so a link
// that got around is dealt with by stopping, not by hoping.
export function GrocerySharing({
	open,
	onOpenChange,
}: {
	open: boolean
	onOpenChange: (open: boolean) => void
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogTitle>share list</DialogTitle>
				<DialogDescription>
					anyone with the link can see what&apos;s on your list and what&apos;s
					in your cart. they can&apos;t change it, and they don&apos;t see which
					recipes it&apos;s for.
				</DialogDescription>
				{open ? <SharingLink /> : null}
			</DialogContent>
		</Dialog>
	)
}

function SharingLink() {
	const client = useQueryClient()
	const [copied, setCopied] = useState(false)
	const [copyError, setCopyError] = useState(false)

	const share = useQuery({
		queryKey: shareKey,
		queryFn: () => getMyGroceryShare(),
	})

	const start = useMutation({
		mutationFn: () => shareGroceries(),
		onSuccess: async (value) => {
			// A read already under way would land the old state over this one.
			await client.cancelQueries({ queryKey: shareKey })
			client.setQueryData(shareKey, value)

			// Only a failed stop: one still running keeps its state.
			if (stop.isError) stop.reset()
		},
	})

	const stop = useMutation({
		mutationFn: () => stopSharingGroceries(),
		onSuccess: async () => {
			await client.cancelQueries({ queryKey: shareKey })
			client.setQueryData(shareKey, null)

			if (start.isError) start.reset()

			setCopied(false)
			setCopyError(false)
		},
	})

	const copy = async (path: string) => {
		try {
			await navigator.clipboard.writeText(
				new URL(path, window.location.origin).href,
			)
			setCopied(true)
			setCopyError(false)
		} catch {
			setCopyError(true)
		}
	}

	if (share.isPending) return <output>loading…</output>

	if (share.isError)
		return (
			<div role="alert" className="space-y-3">
				<p className="text-sm">couldn&apos;t load your link.</p>
				<Button variant="outline" onClick={() => void share.refetch()}>
					try again
				</Button>
			</div>
		)

	const error = start.error ?? stop.error

	return (
		<div className="space-y-4">
			{share.data ? (
				<>
					<a
						href={share.data.path}
						className="block min-w-0 text-sm break-all underline"
					>
						{share.data.path}
					</a>
					<p className="text-muted-foreground text-sm">
						{share.data.lastOpenedAt
							? `last opened ${openedFormat.format(share.data.lastOpenedAt)}`
							: 'not opened yet'}
					</p>
					<div className="flex flex-wrap gap-3">
						<Button onClick={() => void copy(share.data!.path)}>
							copy link
						</Button>
						<Button
							variant="outline"
							disabled={stop.isPending}
							onClick={() => stop.mutate()}
						>
							{stop.isPending ? 'stopping…' : 'stop sharing'}
						</Button>
					</div>
				</>
			) : (
				<>
					<p className="text-sm">
						your list isn&apos;t shared. sharing makes a new link; one you
						stopped never works again.
					</p>
					<Button disabled={start.isPending} onClick={() => start.mutate()}>
						{start.isPending ? 'making link…' : 'share list'}
					</Button>
				</>
			)}
			{error ? <FieldError>{error.message}</FieldError> : null}
			{copied ? <output className="text-sm">link copied</output> : null}
			{copyError ? (
				<p role="alert" className="text-sm">
					couldn&apos;t copy — use the link above.
				</p>
			) : null}
		</div>
	)
}
