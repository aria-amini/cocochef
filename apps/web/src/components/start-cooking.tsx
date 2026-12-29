import { useStage } from '@cocochef/shared/cooking/use-stage'
import { foodOf } from '@cocochef/shared/pantry/foods'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { count } from '@cocochef/shared/utils/count'
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import { useState } from 'react'

import { AuthDialog } from '@/components/auth-dialog'
import { PantrySprite } from '@/components/pantry-sprite'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'

// The way to cook a recipe, one button whatever is home. With food still to
// get, it asks: the shop first, or straight to the stove.
export function StartCooking({
	recipeId,
	shop,
	at,
}: {
	recipeId: string
	shop: RecipeShop
	// Where the recipe is, as the page has it.
	at: ReturnType<typeof useStage>
}) {
	const navigate = useNavigate()
	const [asking, setAsking] = useState(false)
	const [going, setGoing] = useState(false)

	if (shop.signedOut) return <SignInToCook />

	// Its button waits until it knows what to say.
	if (!at.stage) return null

	const { at: where, toGet } = at.stage

	async function cook() {
		setGoing(true)

		if (where === 'cooking' || (await at.start())) {
			await navigate({ to: '/cooking', search: { recipe: recipeId } })
			setAsking(false)
		}

		setGoing(false)
	}

	async function goShopping() {
		setGoing(true)

		if (await at.addMissing()) {
			await navigate({ to: '/groceries' })
			setAsking(false)
		}

		setGoing(false)
	}

	return (
		<>
			<Button
				size="lg"
				disabled={going}
				onClick={() => {
					if (toGet.length) setAsking(true)
					else void cook()
				}}
			>
				{where === 'cooking' ? 'keep cooking' : 'start cooking'}
			</Button>
			<Dialog open={asking} onOpenChange={(open) => !going && setAsking(open)}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>go shopping first?</DialogTitle>
						<DialogDescription>
							you still need {count(toGet.length, 'thing', 'things')} for this.
						</DialogDescription>
					</DialogHeader>
					<ul className="grid grid-cols-4 gap-x-2 gap-y-3">
						{toGet.map((row) => (
							<li
								key={row.line}
								className="flex min-w-0 flex-col items-center gap-1 text-center"
							>
								<PantrySprite
									look={ingredientItemLook(row.line) ?? { key: 'shaker-jar' }}
									className="size-11"
								/>
								<span className="line-clamp-2 max-w-full text-sm leading-tight">
									{foodOf(row.line)?.name ?? row.name}
								</span>
							</li>
						))}
					</ul>
					<DialogFooter>
						<Button
							variant="outline"
							size="lg"
							disabled={going}
							onClick={() => void cook()}
						>
							skip, start cooking
						</Button>
						<Button
							size="lg"
							disabled={going}
							onClick={() => void goShopping()}
						>
							go shopping
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}

// The same on its own, where no page has read where the recipe is.
export function StartCookingAlone({
	recipeId,
	shop,
}: {
	recipeId: string
	shop: RecipeShop
}) {
	return (
		<StartCooking
			recipeId={recipeId}
			shop={shop}
			at={useStage(recipeId, shop)}
		/>
	)
}

// A visitor's way in: cooking and the list are kept by an account.
function SignInToCook() {
	const router = useRouter()
	const [open, setOpen] = useState(false)

	const pathname = useRouterState({
		select: (now) => now.location.pathname,
	})

	return (
		<>
			<Button size="lg" onClick={() => setOpen(true)}>
				start cooking
			</Button>
			<AuthDialog
				open={open}
				onOpenChange={setOpen}
				redirect={pathname}
				// Signed in, the page loads again as the account sees it.
				onSuccess={() => void router.invalidate()}
			/>
		</>
	)
}
