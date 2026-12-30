import type { Restock } from '@cocochef/shared/groceries/restock'
import {
	kept,
	type useNextGrocery,
} from '@cocochef/shared/groceries/use-next-grocery'
import { foodOf } from '@cocochef/shared/pantry/foods'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'
import { ingredientSubject } from '@cocochef/shared/recipes/ingredient-line'
import { lineCompletion } from '@cocochef/shared/recipes/line-completion'
import { CaretRightIcon, CheckIcon, PlusIcon } from '@phosphor-icons/react'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { FoodPicture } from '@/components/food-picture'
import { GroceryLine } from '@/components/grocery-line'
import { IngredientCombobox } from '@/components/ingredient-combobox'
import { MoreLink, PageSection } from '@/components/page-section'
import { PantrySprite } from '@/components/pantry-sprite'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

type Groceries = ReturnType<typeof useNextGrocery>

const lookOf = (text: string) =>
	ingredientItemLook(text) ?? { key: 'shaker-jar' as const }

const levelWords = { low: 'running low', out: 'out' }

// The list on home, whatever put it there. Wide, there's room to use it in
// place; on a phone it is a row to see, and the list is a tap away.
export function GroceryGlance({
	beside = false,
	...props
}: {
	groceries: Groceries
	restock: Restock[]
	// Next to tonight's dinner, whose own button leads.
	beside?: boolean
}) {
	return (
		<>
			<div className="lg:hidden">
				<GroceryRow {...props} />
			</div>
			<div className="hidden lg:block">
				<GroceryPanel beside={beside} {...props} />
			</div>
		</>
	)
}

// One row on a phone.
const places = 4

function GroceryRow({
	groceries,
	restock,
}: {
	groceries: Groceries
	restock: Restock[]
}) {
	const { waiting, inCart } = groceries
	const shown = waiting.length > places ? waiting.slice(0, places - 1) : waiting
	const more = waiting.length - shown.length

	// With nothing else to buy, the row offers food. Taken, it stays put with a
	// tick, so the next one is still under the thumb.
	const offers = restock.slice(0, places)
	const offered = offers.map((food) => groceries.lineFor(food.name)?.id)

	const offering =
		offers.length > 0 &&
		!inCart.length &&
		waiting.every((line) => offered.includes(line.id))

	return (
		<PageSection
			title="groceries"
			end={
				<MoreLink to="/groceries">
					{waiting.length
						? `${waiting.length} to buy`
						: inCart.length
							? 'put it away'
							: 'add'}
				</MoreLink>
			}
		>
			{offering ? (
				<ul className="grid grid-cols-4 gap-2">
					{offers.map((food) => {
						const line = groceries.lineFor(food.name)

						return (
							<li key={food.name} className="min-w-0">
								<button
									type="button"
									aria-label={`${food.name} on your list`}
									aria-pressed={!!line}
									onClick={() =>
										void (line
											? groceries.remove(line.id)
											: groceries.add(food.name, food.brand))
									}
									className="flex w-full flex-col items-center gap-1 text-center"
								>
									<span className="relative">
										<FoodPicture
											food={food.name}
											brand={food.brand}
											look={lookOf(food.name)}
											className="size-14"
										/>
										<span
											className={cn(
												'absolute -right-2.5 -bottom-1 grid size-6 place-items-center rounded-full transition-colors',
												line
													? 'bg-primary text-primary-foreground'
													: 'bg-secondary text-secondary-foreground',
											)}
										>
											{line ? (
												<CheckIcon size={12} weight="bold" aria-hidden />
											) : (
												<PlusIcon size={12} weight="bold" aria-hidden />
											)}
										</span>
									</span>
									<span className="flex max-w-full flex-col text-sm leading-tight">
										<span className="line-clamp-2">{food.name}</span>
										{food.level ? (
											<span className="text-muted-foreground text-xs">
												{levelWords[food.level]}
											</span>
										) : null}
									</span>
								</button>
							</li>
						)
					})}
				</ul>
			) : waiting.length ? (
				<ul className="grid grid-cols-4 gap-2">
					{shown.map((line) => (
						<li
							key={line.id}
							className="flex min-w-0 flex-col items-center gap-1 text-center"
						>
							<PantrySprite look={lookOf(line.text)} className="size-14" />
							<span className="line-clamp-2 max-w-full text-sm leading-tight">
								{foodOf(line.text)?.name ?? ingredientSubject(line.text)}
							</span>
						</li>
					))}
					{more ? (
						<li>
							<Link
								to="/groceries"
								aria-label={`${more} more on your list`}
								className="group flex flex-col items-center gap-1"
							>
								<span className="bg-secondary text-secondary-foreground group-hover:bg-secondary/70 grid size-14 place-items-center rounded-full text-base font-bold transition-colors">
									+{more}
								</span>
								<span className="text-sm leading-tight">more</span>
							</Link>
						</li>
					) : null}
				</ul>
			) : (
				<p className="text-muted-foreground -mt-2 text-base">
					{inCart.length ? 'everything is in the cart' : 'nothing to buy'}
				</p>
			)}
		</PageSection>
	)
}

// As much of the list as fits beside the dinners.
const rows = 6

// A list shorter than this has room for food to add.
const short = 5

function GroceryPanel({
	groceries,
	restock,
	beside,
}: {
	beside: boolean
	groceries: Groceries
	restock: Restock[]
}) {
	const { waiting, inCart } = groceries

	// What was ticked here stays where it was, to take back.
	const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set())

	async function check(id: string, checked: boolean) {
		setTicked((now) => new Set(now).add(id))
		await groceries.tick(id, checked)
		// Saved, it can turn out to be another page's line, read back as that.
		setTicked((now) => new Set(now).add(kept(id)))
	}

	const lines = groceries.lines.filter(
		(line) => !line.inCart || ticked.has(line.id),
	)

	const shown = lines.length > rows ? lines.slice(0, rows - 1) : lines
	const more = lines.length - shown.length

	const offers = restock
		.filter((food) => !groceries.lineFor(food.name))
		.slice(0, Math.max(0, short - lines.length))

	return (
		<section
			aria-labelledby="home-groceries"
			className="bg-card border-border rounded-xl border py-4"
		>
			<div className="mb-3 flex items-baseline justify-between gap-3 px-4">
				<h2 id="home-groceries" className="text-xl">
					groceries
				</h2>
				{waiting.length ? (
					<span className="text-muted-foreground font-semibold">
						{waiting.length} to buy
					</span>
				) : null}
			</div>
			<AddField onAdd={(text) => void groceries.add(text)} />
			{shown.length ? (
				<ul className="divide-border mt-2 divide-y px-4">
					{shown.map((line) => (
						<li key={line.id}>
							<GroceryLine
								small
								id={`home-tick-${line.id}`}
								item={line}
								checked={line.inCart}
								sayFor={false}
								onCheck={(checked) => void check(line.id, checked)}
							/>
						</li>
					))}
					{more ? (
						<li>
							<Link
								to="/groceries"
								className="text-secondary-foreground hover:text-foreground flex min-h-11 items-center gap-1 font-semibold transition-colors"
							>
								{more} more
								<CaretRightIcon size={14} weight="bold" aria-hidden />
							</Link>
						</li>
					) : null}
				</ul>
			) : null}
			{offers.length ? (
				<div className="mt-3 px-4">
					<h3 className="text-muted-foreground text-sm font-semibold">
						you might need
					</h3>
					<ul className="divide-border divide-y">
						{offers.map((food) => (
							<li key={food.name} className="flex min-h-14 items-center gap-3">
								<FoodPicture
									food={food.name}
									brand={food.brand}
									look={lookOf(food.name)}
									className="size-9"
								/>
								<span className="flex min-w-0 flex-1 flex-col leading-tight">
									<span className="truncate text-base font-semibold">
										{food.name}
									</span>
									{food.level ? (
										<span className="text-muted-foreground text-sm">
											{levelWords[food.level]}
										</span>
									) : null}
								</span>
								<Button
									variant="secondary"
									size="icon-sm"
									aria-label={`add ${food.name} to your list`}
									onClick={() => void groceries.add(food.name, food.brand)}
								>
									<PlusIcon weight="bold" aria-hidden />
								</Button>
							</li>
						))}
					</ul>
				</div>
			) : null}
			{groceries.total ? (
				<div className="mt-3 px-4">
					<Link
						to="/groceries"
						className={buttonVariants({
							variant: beside ? 'outline' : 'default',
							size: 'lg',
							className: 'w-full',
						})}
					>
						{!waiting.length
							? 'put it away'
							: inCart.length
								? 'keep shopping'
								: 'start shopping'}
					</Link>
				</div>
			) : null}
		</section>
	)
}

function AddField({ onAdd }: { onAdd: (text: string) => void }) {
	const [text, setText] = useState('')

	const submit = () => {
		const trimmed = text.trim()

		if (!trimmed) return
		onAdd(trimmed)
		setText('')
	}

	return (
		<div className="border-input bg-background focus-within:border-foreground/40 relative mx-4 flex min-h-12 items-center gap-2 rounded-md border pr-1.5 pl-3 transition-colors">
			<PlusIcon
				size={16}
				weight="bold"
				aria-hidden
				className="text-muted-foreground shrink-0"
			/>
			<div className="min-w-0 flex-1">
				<IngredientCombobox
					bare
					required={false}
					name="grocery"
					label="add to your list"
					placeholder="add milk, eggs…"
					maxLength={200}
					completion={lineCompletion}
					value={text}
					onChange={setText}
					inputClassName="px-0 font-normal"
					onKeyDown={(event) => {
						if (event.key !== 'Enter') return
						event.preventDefault()
						submit()
					}}
				/>
			</div>
			{text.trim() ? (
				<Button
					size="sm"
					onPointerDown={(event) => event.preventDefault()}
					onClick={submit}
				>
					add
				</Button>
			) : null}
		</div>
	)
}
