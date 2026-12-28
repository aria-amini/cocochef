import {
	useRecipeShare,
	visibilities,
} from '@cocochef/shared/sharing/use-recipe-share'
import { useMutation } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { FieldError } from '@/components/recipe-form'
import { ExportRecipeButton } from '@/components/recipe-transfer'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from '@/components/ui/dialog'
import { authClient } from '@/lib/auth/client'
import { createWebSharingLink } from '@/lib/sharing/server'
import { cn } from '@/lib/utils/ui'

// The one place for getting a recipe out of the app: a link to it, or a file.
// Opened from the recipe's menu.
export function RecipeSharing({
	recipe,
	imported,
	open,
	onOpenChange,
}: {
	recipe: { id: string; title: string }
	imported: boolean
	open: boolean
	onOpenChange: (open: boolean) => void
}) {
	return (
		<>
			<Dialog open={open} onOpenChange={onOpenChange}>
				<DialogContent>
					<DialogTitle>share recipe</DialogTitle>
					<DialogDescription>
						share the recipe without sharing your notes or cooking history.
					</DialogDescription>
					{open ? (
						<SharingOptions
							key={recipe.id}
							recipeId={recipe.id}
							imported={imported}
						/>
					) : null}
					<div className="border-border space-y-2 border-t pt-4">
						<p className="text-muted-foreground text-sm">
							or save a backup file, with your notes, to import into another
							cocochef. uploaded photos aren't included.
						</p>
						<ExportRecipeButton recipe={recipe} />
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}

function SharingOptions({
	recipeId,
	imported,
}: {
	recipeId: string
	imported: boolean
}) {
	const session = authClient.useSession()
	const account = session.data?.user

	const { profile, share, update, visibility, setVisibility, path } =
		useRecipeShare(recipeId)

	const [webPath, setWebPath] = useState<string>()
	const [copied, setCopied] = useState(false)
	const [copyError, setCopyError] = useState(false)

	const web = useMutation({
		mutationFn: () => createWebSharingLink({ data: { id: recipeId } }),
		onSuccess: (value) => {
			if (value) setWebPath(`/sites/${value.site}/${value.slug}`)
		},
	})

	// Cleared once it's saved: until then the old link can still be copied.
	const change = (next: 'private' | 'public') =>
		setVisibility(next, () => setCopied(false))

	const copy = async (value: string) => {
		try {
			await navigator.clipboard.writeText(
				new URL(value, window.location.origin).href,
			)
			setCopied(true)
			setCopyError(false)
		} catch {
			setCopyError(true)
		}
	}

	return (
		<div className="space-y-5">
			{imported ? (
				<div className="border-border space-y-3 border-b pb-5">
					<p className="text-sm">
						this web recipe has a shared source page. sharing that link
						doesn&apos;t reveal that it&apos;s on your shelf.
					</p>
					<Button
						variant="outline"
						disabled={web.isPending}
						onClick={() => web.mutate()}
					>
						{web.isPending ? 'creating link…' : 'get source recipe link'}
					</Button>
					{webPath ? <ShareAddress path={webPath} onCopy={copy} /> : null}
					{web.isError ? <FieldError>{web.error.message}</FieldError> : null}
				</div>
			) : null}
			{session.isPending || profile.isPending || share.isPending ? (
				<output>loading sharing options…</output>
			) : !account ? (
				<p className="text-sm">
					<Link to="/auth/signup" className="underline">
						create an account
					</Link>{' '}
					to publish your own recipes.
				</p>
			) : profile.isError || share.isError ? (
				<div role="alert">
					<p>couldn&apos;t load sharing options.</p>
					<Button
						variant="outline"
						onClick={() => {
							void profile.refetch()
							void share.refetch()
						}}
					>
						try again
					</Button>
				</div>
			) : !profile.data ? (
				<p className="text-sm">
					<Link
						to="/settings"
						hash="public-profile"
						className="font-semibold underline"
					>
						choose a public handle
					</Link>{' '}
					before publishing recipes.
				</p>
			) : (
				<form
					className="space-y-4"
					onSubmit={(event) => {
						event.preventDefault()
						const value = new FormData(event.currentTarget).get('visibility')

						if (value === 'private' || value === 'public') change(value)
					}}
				>
					<fieldset className="space-y-3">
						<legend className="mb-3 text-sm font-semibold">
							{imported
								? 'on your public profile'
								: 'who can read this recipe?'}
						</legend>
						{visibilities.map(({ value, says }) => (
							<label
								key={value}
								aria-label={value}
								htmlFor={`visibility-${value}`}
								className={cn(
									'flex cursor-pointer items-start gap-3 rounded-md border p-3',
									visibility === value
										? 'border-border bg-kitchen-yolk/20'
										: 'border-border',
								)}
							>
								<input
									type="radio"
									id={`visibility-${value}`}
									name="visibility"
									value={value}
									checked={visibility === value}
									onChange={() => {
										if (!update.isPending) change(value)
									}}
									aria-disabled={update.isPending || undefined}
									className="accent-kitchen-basil mt-1 size-4 shrink-0"
								/>
								<span>
									<span className="block text-sm font-semibold">{value}</span>
									<span className="text-muted-foreground block text-sm">
										{says}
									</span>
								</span>
							</label>
						))}
					</fieldset>
					{imported ? (
						<p className="text-muted-foreground text-sm">
							this setting controls your profile listing and its link. the
							original shared web recipe remains available separately.
						</p>
					) : null}
					{update.isError ? (
						<FieldError>{update.error.message}</FieldError>
					) : null}
					{update.isSuccess ? (
						<output className="text-sm">visibility saved</output>
					) : null}
					{path ? <ShareAddress path={path} onCopy={copy} /> : null}
				</form>
			)}
			{copied ? <output className="text-sm">link copied</output> : null}
			{copyError ? (
				<p role="alert" className="text-sm">
					couldn&apos;t copy — use the link above.
				</p>
			) : null}
		</div>
	)
}

function ShareAddress({
	path,
	onCopy,
}: {
	path: string
	onCopy: (value: string) => Promise<void>
}) {
	return (
		<div className="flex flex-wrap items-center gap-3">
			<a href={path} className="min-w-0 text-sm break-all underline">
				{path}
			</a>
			<Button variant="outline" type="button" onClick={() => void onCopy(path)}>
				copy link
			</Button>
		</div>
	)
}
