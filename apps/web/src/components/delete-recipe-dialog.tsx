import { goingWords, useLinesGoing } from '@cocochef/shared/recipes/use-save'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'

// The one way a recipe leaves the shelf: from the saved bookmark and from the
// editor's delete. A recipe from the web only comes off this cook's shelf; one
// they wrote is gone. Its foods still waiting on the list can go with it,
// and do unless the cook says not: a recipe let go of is rarely still made.
export function DeleteRecipeDialog({
	open,
	onOpenChange,
	recipeId,
	title,
	shared,
	pending,
	onConfirm,
}: {
	open: boolean
	onOpenChange: (open: boolean) => void
	recipeId: string | undefined
	title: string
	shared: boolean
	pending: boolean
	onConfirm: (groceries: boolean) => void
}) {
	const [groceries, setGroceries] = useState(true)
	const [wasOpen, setWasOpen] = useState(open)

	// Each time it opens, the offer starts ticked again.
	if (open !== wasOpen) {
		setWasOpen(open)

		if (open) setGroceries(true)
	}

	const going = useLinesGoing(recipeId, open)
	const { verb, says } = goingWords(shared)
	const listed = going.data ?? 0

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent showCloseButton={false}>
				<DialogHeader>
					<DialogTitle>
						{verb} {title || 'this recipe'}?
					</DialogTitle>
					<DialogDescription>{says}</DialogDescription>
				</DialogHeader>
				{listed ? (
					<label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
						<input
							type="checkbox"
							checked={groceries}
							onChange={(event) => setGroceries(event.target.checked)}
							className="accent-kitchen-basil size-5 shrink-0"
						/>
						also take its {listed === 1 ? 'food' : `${listed} foods`} off your
						list
					</label>
				) : null}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={pending}
						onClick={() => onOpenChange(false)}
					>
						keep it
					</Button>
					<Button
						variant="destructive"
						// Not before it knows whether there's anything to offer.
						disabled={pending || going.isFetching}
						onClick={() => onConfirm(!!listed && groceries)}
					>
						{pending ? (shared ? 'removing…' : 'deleting…') : verb}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
