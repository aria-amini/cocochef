import {
	type FreshFood,
	useDoneCooking,
} from '@cocochef/shared/cooking/use-cook-done'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { CheckIcon } from '@phosphor-icons/react'
import { useRef, useState } from 'react'

import { ItemSheet } from '@/components/item-sheet'
import { PantrySprite } from '@/components/pantry-sprite'
import { SheetHead } from '@/components/recipe-ready'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

// The steps' end on the recipe page: done cooking, while it's in progress.
// Every step ticked asks too.
export function DoneCooking({
	recipeId,
	shop,
	stepsDone,
}: {
	recipeId: string
	shop: RecipeShop
	stepsDone: boolean
}) {
	const button = useRef<HTMLButtonElement>(null)
	const { inProgress, ...done } = useDoneCooking(recipeId, shop, stepsDone)

	return (
		<>
			{inProgress ? (
				<Button
					ref={button}
					variant="outline"
					onClick={done.start}
					size="lg"
					className="mt-4 w-full"
				>
					<CheckIcon weight="bold" aria-hidden className="text-kitchen-basil" />
					done cooking
				</Button>
			) : null}
			{done.asking ? (
				<AnyLeft
					anchor={() => button.current}
					fresh={done.fresh}
					onClose={done.stopAsking}
					onDone={(usedUp) => void done.finish(usedUp)}
				/>
			) : null}
		</>
	)
}

// Each fresh food, used up or with some left. Used up is the likelier, so
// it's what each starts at.
export function AnyLeft({
	anchor,
	fresh,
	onClose,
	onDone,
}: {
	anchor: () => Element | null
	fresh: readonly FreshFood[]
	onClose: () => void
	onDone: (usedUp: readonly FreshFood[]) => void
}) {
	// The foods with some left, by pantry item; the rest were used up.
	const [left, setLeft] = useState<ReadonlySet<string>>(() => new Set())

	return (
		<ItemSheet anchor={anchor} title="any left?" wide onClose={onClose}>
			<SheetHead>any left?</SheetHead>
			<ul className="flex flex-col">
				{fresh.map((food) => {
					const look = ingredientItemLook(food.line)
					const some = left.has(food.id)

					return (
						<li key={food.id} className="flex min-h-13 items-center gap-3 py-1">
							<span
								aria-hidden
								className="grid size-6 shrink-0 place-items-center"
							>
								{look ? <PantrySprite look={look} className="size-6" /> : null}
							</span>
							<span className="min-w-0 flex-1 text-base wrap-break-word">
								{food.name}
							</span>
							<fieldset className="border-input grid shrink-0 grid-cols-2 overflow-hidden rounded-md border">
								<legend className="sr-only">any {food.name} left?</legend>
								{(
									[
										{ some: false, label: 'used it' },
										{ some: true, label: 'some left' },
									] as const
								).map((option) => (
									<button
										key={option.label}
										type="button"
										aria-pressed={some === option.some}
										onClick={() =>
											setLeft((now) => {
												const next = new Set(now)

												if (option.some) next.add(food.id)
												else next.delete(food.id)

												return next
											})
										}
										className={cn(
											'border-input flex min-h-9 items-center justify-center px-3 text-sm font-semibold whitespace-nowrap transition-colors not-first:border-l',
											some === option.some
												? 'bg-kitchen-yolk/30'
												: 'hover:bg-muted/60',
										)}
									>
										{option.label}
									</button>
								))}
							</fieldset>
						</li>
					)
				})}
			</ul>
			<Button
				onClick={() => onDone(fresh.filter((food) => !left.has(food.id)))}
				className="w-full"
			>
				done cooking
			</Button>
		</ItemSheet>
	)
}
