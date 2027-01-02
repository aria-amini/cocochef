import { useCookDone } from '@cocochef/shared/cooking/use-cook-done'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { useRouter } from '@tanstack/react-router'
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

// The end of a cook, after its last step. Solid once every step is ticked, and
// asked about before then. A recipe
// with none is still cooked, from its ingredients.
export function DoneCooking({
	recipeId,
	shop,
	left,
	finishing,
	onFinishing,
}: {
	recipeId: string
	shop: RecipeShop
	// How many steps aren't ticked.
	left: number
	finishing: boolean
	onFinishing: (finishing: boolean) => void
}) {
	const router = useRouter()
	const { settled } = useTicks(recipeId)
	const cook = useCookDone(recipeId, shop)
	const [asking, setAsking] = useState(false)

	async function finish() {
		// Tapped twice as the question closes, it's cooked once.
		if (finishing) return

		const entry = () => router.state.location.state.__TSR_key
		const here = entry()

		setAsking(false)
		onFinishing(true)
		await settled()

		// Left meanwhile, the cook stays where they went.
		if ((await cook.cooked()) && entry() === here)
			await router.navigate({ to: '/' })
		onFinishing(false)
	}

	return (
		<>
			<Button
				size="lg"
				variant={left ? 'outline' : 'default'}
				// What's home says which food it used up.
				disabled={finishing || shop.reading || cook.reading}
				onClick={() => {
					if (left) setAsking(true)
					else void finish()
				}}
			>
				done cooking
			</Button>
			<Dialog open={asking} onOpenChange={setAsking}>
				<DialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>done already?</DialogTitle>
						<DialogDescription>
							{left} {left === 1 ? "step isn't" : "steps aren't"} ticked off
							yet.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button variant="outline" onClick={() => setAsking(false)}>
							not yet
						</Button>
						<Button onClick={() => void finish()}>done cooking</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}
