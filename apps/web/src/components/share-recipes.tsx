import type { ShelfRecipe } from '@cocochef/shared/recipes/shelf'
import {
	type Picks,
	usePublishing,
} from '@cocochef/shared/sharing/use-publishing'
import { goingPrivate } from '@cocochef/shared/sharing/use-recipe-share'
import { ShareNetworkIcon } from '@phosphor-icons/react'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'

import { PageSection } from '@/components/page-section'
import { RecipeThumb } from '@/components/recipe-thumb'
import { TickBox } from '@/components/tick-box'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from '@/components/ui/dialog'
import { shareLink } from '@/lib/utils/share-link'

// Your recipes as a list to tick: the ticked ones are in your gallery.
export function ShareRecipes({
	recipes,
	picks,
	onPick,
	onClose,
}: {
	recipes: readonly ShelfRecipe[]
	picks: Picks
	onPick: (picks: Picks) => void
	onClose: () => void
}) {
	const router = useRouter()
	const navigate = useNavigate()

	const {
		handle,
		name,
		unnamed,
		readName,
		isPublic,
		listed,
		all,
		live,
		adding,
		removing,
		toggle,
		toggleAll,
		save,
	} = usePublishing({
		recipes,
		picks,
		onPick,
		onSaved: async (at, count) => {
			await router.invalidate({ sync: true }).catch(() => undefined)
			onClose()

			if (count)
				toast.success(`${count} in your gallery`, {
					position: 'bottom-center',
					action: {
						label: 'view',
						onClick: () =>
							void navigate({ to: '/$handle', params: { handle: at } }),
					},
				})
			else
				toast.success('all your recipes are private', {
					position: 'bottom-center',
				})
		},
	})

	const [asking, setAsking] = useState(false)

	// Nothing goes public before the name it's under is shown.
	const blocked = adding > 0 && !!unnamed

	const change =
		adding && removing
			? `make ${adding} public and ${removing} private`
			: adding
				? `make ${adding} public`
				: `make ${removing} private`

	return (
		<PageSection
			title="share recipes"
			end={
				<Button
					variant="secondary"
					size="sm"
					disabled={save.isPending}
					onClick={() => setAsking(toggleAll())}
				>
					{all ? 'clear all' : 'select all'}
				</Button>
			}
		>
			<div className="flex min-h-12 flex-wrap items-center justify-between gap-3">
				<p className="text-muted-foreground text-base">
					anyone can read the ones you tick
					{handle ? (
						<>
							, in your gallery at{' '}
							<span className="text-foreground font-semibold">/{handle}</span>
							{name ? (
								<>
									{' '}
									under the name{' '}
									<span className="text-foreground font-semibold">{name}</span>
								</>
							) : null}
							{' · '}
							<Link
								to="/settings"
								hash="public-profile"
								className="underline underline-offset-2"
							>
								change
							</Link>
						</>
					) : null}
				</p>
				{unnamed === 'failed' ? (
					<Button variant="outline" onClick={readName}>
						couldn&apos;t load your gallery — try again
					</Button>
				) : null}
				{/* It has an address to send once a recipe is in it. */}
				{handle && live ? (
					<Button
						variant="outline"
						onClick={() => void shareLink(`/${handle}`, 'my recipes')}
					>
						<ShareNetworkIcon weight="bold" aria-hidden />
						share my gallery
					</Button>
				) : null}
			</div>
			<ul aria-label="recipes to share" className="divide-border divide-y">
				{recipes.map((recipe) => {
					const shared = isPublic(recipe)

					return (
						<li key={recipe.id}>
							<label
								htmlFor={`share-${recipe.id}`}
								className="hover:bg-muted/60 flex min-h-12 cursor-pointer items-center gap-3 py-1 transition-colors"
							>
								<TickBox
									id={`share-${recipe.id}`}
									aria-label={recipe.title}
									checked={shared}
									disabled={save.isPending}
									onChange={() => toggle(recipe)}
								/>
								<RecipeThumb
									title={recipe.title}
									imageUrl={recipe.imageUrl}
									className="size-8"
									glyphSize={18}
								/>
								<span className="min-w-0 flex-1 truncate text-base font-semibold lowercase">
									{recipe.title}
								</span>
								<span
									aria-hidden
									className="text-muted-foreground shrink-0 text-sm"
								>
									{shared ? 'public' : 'private'}
								</span>
							</label>
						</li>
					)
				})}
			</ul>
			<div className="bottom-fab bg-card floating sticky z-10 flex items-center gap-2 p-2 pl-4 md:bottom-4 md:w-md md:self-center">
				<p className="min-w-0 flex-1 text-sm font-semibold tabular-nums">
					{save.isError ? (
						<span role="alert">couldn&apos;t save — try again</span>
					) : (
						`${listed} of ${recipes.length} public`
					)}
				</p>
				<Button variant="ghost" disabled={save.isPending} onClick={onClose}>
					cancel
				</Button>
				<Button
					disabled={save.isPending || blocked}
					onClick={() => (adding || removing ? setAsking(true) : onClose())}
				>
					{save.isPending ? 'saving…' : adding || removing ? 'save' : 'done'}
				</Button>
			</div>
			{/* Either way has a catch for others, so both are asked about. Going back
			    keeps the ticks, to leave some out. */}
			<Dialog open={asking} onOpenChange={setAsking}>
				<DialogContent>
					<DialogTitle>{change}?</DialogTitle>
					<DialogDescription>
						{adding
							? 'anyone will be able to read what you make public. your notes and cooking history stay private. '
							: null}
						{removing ? goingPrivate : null}
					</DialogDescription>
					<div className="flex justify-end gap-2">
						<Button variant="ghost" onClick={() => setAsking(false)}>
							go back
						</Button>
						<Button
							disabled={blocked}
							onClick={() => {
								setAsking(false)
								save.mutate()
							}}
						>
							{adding && removing ? 'save changes' : change}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</PageSection>
	)
}
