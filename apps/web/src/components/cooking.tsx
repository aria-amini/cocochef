import {
	type FreshFood,
	useCookDone,
} from '@cocochef/shared/cooking/use-cook-done'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { ingredientHeading } from '@cocochef/shared/recipes/ingredient-line'
import {
	checkableStepIndexes,
	stepRows,
} from '@cocochef/shared/recipes/step-groups'
import { useRecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import { useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'

import { CookingFrame } from '@/components/cooking-frame'
import { IngredientText } from '@/components/ingredient-text'
import { PantrySprite } from '@/components/pantry-sprite'
import { AnyLeft } from '@/components/recipe-cook'
import { TickBox } from '@/components/tick-box'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

export type CookingDish = {
	id: string
	title: string
	ingredients: string[]
	steps: string[]
}

// At the stove: the whole recipe, bigger than its page has it and with nothing
// else around. A step can be ticked to keep the place, and never has to be. More
// than one dish, each has a tab.
export function Cooking({
	dishes,
	first,
}: {
	dishes: CookingDish[]
	// The dish it was opened on.
	first: string | undefined
}) {
	const router = useRouter()
	const [at, setAt] = useState(first ?? dishes[0]?.id)
	const [cooked, setCooked] = useState<readonly string[]>([])
	const left = dishes.filter((dish) => !cooked.includes(dish.id))
	const dish = left.find((each) => each.id === at) ?? left[0]

	if (!dish) return null

	// On to another dish that is on the stove too, else home.
	async function next(done: string) {
		const other = left.find((each) => each.id !== done)

		if (other) {
			setCooked([...cooked, done])
			setAt(other.id)
			window.scrollTo({ top: 0 })
		} else await router.navigate({ to: '/', replace: true })
	}

	return (
		<CookingOne
			key={dish.id}
			dish={dish}
			onCooked={() => void next(dish.id)}
			tabs={(busy) =>
				left.length > 1 ? (
					<nav
						aria-label="dishes"
						className="border-border mx-auto flex max-w-5xl gap-6 overflow-x-auto border-b px-6"
					>
						{left.map((each) => (
							<button
								key={each.id}
								type="button"
								aria-pressed={each.id === dish.id}
								// Which dish is next is settled once this one is.
								disabled={busy}
								onClick={() => {
									setAt(each.id)
									window.scrollTo({ top: 0 })
								}}
								className={cn(
									'min-h-12 max-w-64 shrink-0 truncate border-b-3 text-base font-semibold lowercase transition-colors',
									each.id === dish.id
										? 'border-kitchen-tomato'
										: 'text-muted-foreground hover:text-foreground border-transparent',
								)}
							>
								{each.title}
							</button>
						))}
					</nav>
				) : null
			}
		/>
	)
}

function CookingOne({
	dish,
	tabs,
	onCooked,
}: {
	dish: CookingDish
	tabs: (busy: boolean) => React.ReactNode
	onCooked: () => void
}) {
	const router = useRouter()
	const { checked, toggle, settled } = useTicks(dish.id)
	const shop = useRecipeShop(dish.id, dish.ingredients)
	const cook = useCookDone(dish.id, shop)
	const button = useRef<HTMLButtonElement>(null)
	const [asking, setAsking] = useState(false)
	const [finishing, setFinishing] = useState(false)

	const steps = checkableStepIndexes(dish.steps)
	const done = steps.filter((index) => checked.has(`s${index}`)).length

	async function finish(usedUp: readonly FreshFood[]) {
		const entry = () => router.state.location.state.__TSR_key
		const here = entry()

		setAsking(false)
		setFinishing(true)
		await settled()

		if (!(await cook.finish(usedUp))) setFinishing(false)
		// Left meanwhile, the cook stays where they went.
		else if (entry() === here) onCooked()
	}

	const step = (text: string, index: number, label: string) => (
		<Step
			label={label}
			text={text}
			done={checked.has(`s${index}`)}
			// A tick now would put it back on the stove.
			disabled={finishing}
			onToggle={() => toggle(`s${index}`)}
		/>
	)

	return (
		<CookingFrame
			place={done ? `${done} of ${steps.length} steps` : ''}
			done={done}
			total={steps.length}
			under={tabs(finishing)}
			footer={
				<Button
					ref={button}
					size="lg"
					// What's home says which food to ask about.
					disabled={finishing || shop.reading}
					onClick={() => {
						// Only the cook knows if any of the fresh food is left.
						if (cook.fresh.length) setAsking(true)
						else void finish([])
					}}
				>
					done cooking
				</Button>
			}
		>
			<div className="flex flex-col gap-8">
				<h2 className="text-3xl leading-tight font-extrabold tracking-tight text-balance lowercase">
					{dish.title}
				</h2>
				<div
					className={cn(
						'grid gap-10 md:items-start md:gap-12',
						dish.steps.length && 'md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
					)}
				>
					{/* On a phone the steps lead, with the ingredients under them. A
					    recipe with none is still cooked, from its ingredients. */}
					{dish.steps.length ? (
						<section aria-labelledby="cooking-steps">
							<div className="flex items-center justify-between gap-3">
								<h3 id="cooking-steps" className="text-xl">
									steps
								</h3>
								<button
									type="button"
									onClick={() =>
										document
											.querySelector('#cooking-ingredients')
											?.scrollIntoView()
									}
									className="-my-2 min-h-11 text-base font-semibold underline underline-offset-4 md:hidden"
								>
									ingredients
								</button>
							</div>
							<ol className="mt-2 flex flex-col">
								{stepRows(dish.steps).map((row) => (
									<li key={row.index}>
										{row.kind === 'step' ? (
											step(row.text, row.index, row.label)
										) : (
											<>
												<p className="pt-3 pb-1 text-lg leading-relaxed font-bold">
													{row.text}
												</p>
												<ol>
													{row.children.map((child) => (
														<li key={child.index}>
															{step(child.text, child.index, child.label)}
														</li>
													))}
												</ol>
											</>
										)}
									</li>
								))}
							</ol>
						</section>
					) : null}
					<section
						aria-labelledby="cooking-ingredients"
						className="md:order-first"
					>
						<h3 id="cooking-ingredients" className="scroll-mt-36 text-xl">
							ingredients
						</h3>
						<ul className="mt-2 flex flex-col">
							{dish.ingredients.map((line, index) => (
								// Nothing here is moved or removed.
								// oxlint-disable-next-line react/no-array-index-key
								<Ingredient key={index} line={line} />
							))}
						</ul>
					</section>
				</div>
			</div>
			{asking ? (
				<AnyLeft
					anchor={() => button.current}
					fresh={cook.fresh}
					onClose={() => setAsking(false)}
					onDone={(usedUp) => void finish(usedUp)}
				/>
			) : null}
		</CookingFrame>
	)
}

// A step, all of it a target for a floury finger: ticked, it steps back, so the
// eye finds the next one.
function Step({
	label,
	text,
	done,
	disabled,
	onToggle,
}: {
	label: string
	text: string
	done: boolean
	disabled: boolean
	onToggle: () => void
}) {
	return (
		<label className="flex cursor-pointer items-start gap-4 py-3">
			<TickBox
				className="mt-1"
				aria-label={`step ${label}: ${text}`}
				checked={done}
				disabled={disabled}
				onChange={onToggle}
			/>
			<span
				className={cn(
					'text-xl leading-relaxed transition-opacity',
					done && 'opacity-45',
				)}
			>
				{text}
			</span>
		</label>
	)
}

function Ingredient({ line }: { line: string }) {
	const heading = ingredientHeading(line)
	const look = ingredientItemLook(line)

	if (heading !== undefined)
		return (
			<li className="text-muted-foreground pt-3 text-base font-semibold">
				{heading}
			</li>
		)

	return (
		<li className="flex min-h-14 items-center gap-4 py-1.5">
			<span aria-hidden className="grid size-11 shrink-0 place-items-center">
				{look ? <PantrySprite look={look} className="size-11" /> : null}
			</span>
			<IngredientText text={line} />
		</li>
	)
}
