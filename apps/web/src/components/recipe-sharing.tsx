import { useRecipeShare } from '@cocochef/shared/sharing/use-recipe-share'
import { ShareNetworkIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { FieldError } from '@/components/recipe-form'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from '@/components/ui/dialog'
import { shareLink } from '@/lib/utils/share-link'

// What others lose when a recipe stops being public.
export const goingPrivate =
	'links you sent to a private recipe stop working, and cooks who saved one you made can’t open it.'

// Sharing a recipe of the cook's own: in their gallery, with a
// link to send. Opened from the recipe's menu.
export function RecipeSharing({
	recipe,
	open,
	onOpenChange,
}: {
	recipe: { id: string; title: string }
	open: boolean
	onOpenChange: (open: boolean) => void
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogTitle>share recipe</DialogTitle>
				<DialogDescription>
					anyone can read what&apos;s in your gallery. your notes and cooking
					history stay private.
				</DialogDescription>
				{open ? <SharingOptions key={recipe.id} recipe={recipe} /> : null}
			</DialogContent>
		</Dialog>
	)
}

function SharingOptions({ recipe }: { recipe: { id: string; title: string } }) {
	const { share, update, listed, gallery, publish, unpublish } = useRecipeShare(
		recipe.id,
	)

	const [asking, setAsking] = useState(false)

	const failed = share.isError
		? share
		: !listed && gallery.isError
			? gallery
			: undefined

	if (failed)
		return (
			<div role="alert" className="flex flex-col items-start gap-3">
				<p>couldn&apos;t load sharing options.</p>
				<Button variant="outline" onClick={() => void failed.refetch()}>
					try again
				</Button>
			</div>
		)

	const busy =
		share.isPending ||
		update.isPending ||
		(!listed && (!gallery.data || gallery.isFetching))

	// A failure to save is said below.
	const send = async () => {
		const path = await publish().catch(() => undefined)

		if (path) await shareLink(path, recipe.title)
	}

	if (asking)
		return (
			<div className="flex flex-col gap-3">
				<p className="text-base">{goingPrivate}</p>
				<div className="flex justify-end gap-2">
					<Button variant="ghost" onClick={() => setAsking(false)}>
						go back
					</Button>
					<Button
						onClick={() => {
							setAsking(false)
							void unpublish().catch(() => undefined)
						}}
					>
						make private
					</Button>
				</div>
			</div>
		)

	return (
		<div className="flex flex-col gap-3">
			{!listed && gallery.data ? (
				<p className="text-base">
					it shows under the name{' '}
					<span className="font-semibold">{gallery.data.displayName}</span>, in
					your gallery at{' '}
					<span className="font-semibold">/{gallery.data.handle}</span>
					{' · '}
					<Link
						to="/settings"
						hash="public-profile"
						className="underline underline-offset-2"
					>
						change
					</Link>
				</p>
			) : null}
			<Button size="lg" disabled={busy} onClick={() => void send()}>
				<ShareNetworkIcon weight="bold" aria-hidden />
				{listed ? 'send its link' : 'add to gallery and send link'}
			</Button>
			{listed ? (
				<Button
					variant="outline"
					size="lg"
					disabled={busy}
					onClick={() => setAsking(true)}
				>
					make private
				</Button>
			) : null}
			{update.isError ? <FieldError>{update.error.message}</FieldError> : null}
		</div>
	)
}
