import { categorizeIngredient } from '@cocochef/shared/pantry/catalog'
import type { PantryShelf } from '@cocochef/shared/pantry/kinds'
import { shelvesToShow } from '@cocochef/shared/pantry/shelves'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import {
	useKitchen,
	type NewFood,
	type PantryItem,
} from '@cocochef/shared/pantry/use-kitchen'
import { useWaitingGroceries } from '@cocochef/shared/pantry/use-pantry'
import {
	CaretDownIcon,
	DropIcon,
	GrainsIcon,
	JarIcon,
	PackageIcon,
	PepperIcon,
	ThermometerColdIcon,
	type Icon,
	MagnifyingGlass,
	Plus,
	SnowflakeIcon,
	X,
} from '@phosphor-icons/react'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { z } from 'zod'

import { FoodPicture } from '@/components/food-picture'
import { ItemSheet } from '@/components/item-sheet'
import { DetailPanel } from '@/components/kitchen-page'
import { BackLink } from '@/components/page'
import { PantrySprite } from '@/components/pantry-sprite'
import { buttonVariants } from '@/components/ui/button'
import { listPantry } from '@/lib/pantry/server'
import { cn } from '@/lib/utils/ui'

export const Route = createFileRoute('/_app/pantry/staples')({
	// The shelf a link opens on, by its id.
	validateSearch: z.object({
		shelf: z.string().optional().catch(undefined),
		// Opened to add a food: the search box takes it.
		find: z.boolean().optional().catch(undefined),
	}),
	// Signed out, there is no pantry: its page says how to get one.
	loader: async () => {
		const items = await listPantry()

		if (!items) throw redirect({ to: '/pantry' })

		return items
	},
	head: () => ({ meta: [{ title: 'all your food · cocochef' }] }),
	component: Shelves,
})

// The kitchen's shelves: what's kept, solid, and what the catalog offers,
// dashed. A solid food opens what's low or out about it; a dashed one is
// added at a tap. Editing takes food off.
function Shelves() {
	const router = useRouter()
	const loaded = Route.useLoaderData()
	const { shelf: opened, find } = Route.useSearch()
	const [query, setQuery] = useState('')
	const [editing, setEditing] = useState(false)

	// Shelves whose whole catalog shows, the one a link opened among them.
	// Shelves opened to their food, all closed but the one a link named,
	// since the pantry page already shows what's fresh; and shelves showing
	// all the catalog offers.
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(
		() => new Set(opened ? [opened] : []),
	)

	const [full, setFull] = useState<ReadonlySet<string>>(
		() => new Set(opened ? [opened] : []),
	)

	useEffect(() => {
		if (opened)
			document
				.getElementById(`shelf-${opened}`)
				?.scrollIntoView({ block: 'start' })
	}, [opened])

	const kitchen = useKitchen({
		saved: loaded,
		waiting: useWaitingGroceries(true).data ?? [],
		refresh: () => router.invalidate({ sync: true }),
	})

	const { places, toAdd } = shelvesToShow({
		kept: kitchen.kept,
		adding: kitchen.adding,
		query,
		editing,
		full,
	})

	const searching = query !== ''

	// The food whose sheet is open, read live so a level changed in it shows.
	const [askedId, setAskedId] = useState<string>()
	const asked = kitchen.items.find((item) => item.id === askedId)

	function keepTyped() {
		if (!toAdd) return
		kitchen.keep({ name: toAdd, category: categorizeIngredient(toAdd) })
		setQuery('')
	}

	return (
		// Its own rows only: the pantry tab, kept alive and hidden, has rows with
		// the same marks.
		<main data-staples className="flex-1">
			<div className="flex max-w-3xl flex-col gap-6 p-6 pb-28 md:p-10 md:pb-28">
				<div className="flex flex-col gap-1">
					<BackLink to="/pantry">pantry</BackLink>
					<div className="flex min-h-11 items-center gap-3">
						{/* Named as the pantry and the list are: plainly, in a line. */}
						<h1 className="flex-1 text-lg font-bold">all your food</h1>
						<button
							type="button"
							aria-pressed={editing}
							onClick={() => setEditing((now) => !now)}
							className={buttonVariants({
								variant: 'ghost',
								size: 'lg',
							})}
						>
							{editing ? 'done' : 'edit'}
						</button>
					</div>
					{/* Editing changes what a tap does, so it says so. */}
					{editing ? (
						<p className="text-muted-foreground text-sm">
							tap what you no longer keep
						</p>
					) : null}
				</div>

				<label className="bg-card border-input focus-within:border-foreground/40 flex min-h-11 items-center gap-2 rounded-md border px-3 transition-colors">
					<MagnifyingGlass
						size={18}
						weight="bold"
						aria-hidden
						className="text-muted-foreground shrink-0"
					/>
					<span className="sr-only">find or add a food</span>
					<input
						type="search"
						value={query}
						autoComplete="off"
						maxLength={80}
						placeholder="find or add a food"
						// The page was opened to type a food in.
						// oxlint-disable-next-line jsx-a11y/no-autofocus
						autoFocus={find}
						onChange={(event) => setQuery(event.target.value)}
						onKeyDown={(event) => {
							if (event.key !== 'Enter' || !toAdd) return
							event.preventDefault()
							keepTyped()
						}}
						className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
					/>
				</label>

				{/* Each place's shelves sit under its name. */}
				{places.map(({ place, shelves }) => (
					<section
						key={place}
						aria-label={place}
						className="flex flex-col gap-2"
					>
						<h2 className="text-muted-foreground mt-2 text-sm font-bold first:mt-0">
							{place}
						</h2>
						{shelves.map((shelf) => {
							const isOpen = searching || expanded.has(shelf.id)

							return (
								<section
									key={shelf.id}
									id={`shelf-${shelf.id}`}
									aria-label={shelf.label}
									className="bg-card border-border scroll-mt-4 overflow-hidden rounded-xl border"
								>
									<button
										type="button"
										aria-expanded={isOpen}
										disabled={searching}
										onClick={() =>
											setExpanded((now) => {
												const next = new Set(now)

												if (next.has(shelf.id)) next.delete(shelf.id)
												else next.add(shelf.id)

												return next
											})
										}
										className="hover:bg-muted/40 flex min-h-13 w-full items-center gap-3 px-4 text-left transition-colors disabled:hover:bg-transparent"
									>
										<ShelfIcon
											shelf={shelf.id}
											className={cn(
												'shrink-0',
												shelf.bare && 'text-muted-foreground',
											)}
										/>
										{/* A bare shelf is quieter: nothing kept there yet. */}
										<span
											className={cn(
												'min-w-0 flex-1 text-base font-bold',
												shelf.bare && 'text-muted-foreground',
											)}
										>
											{shelf.label}
										</span>
										{shelf.short && !isOpen ? (
											<span
												className={cn(
													'shrink-0 rounded-md px-1.5 text-xs leading-5 font-bold',
													shelf.short.out
														? 'bg-kitchen-tomato/15'
														: 'bg-kitchen-yolk/25',
												)}
											>
												{shelf.short.label}
											</span>
										) : null}
										{searching ? null : (
											<CaretDownIcon
												size={14}
												weight="bold"
												aria-hidden
												className={cn(
													'text-muted-foreground shrink-0 transition-transform',
													isOpen && 'rotate-180',
												)}
											/>
										)}
									</button>
									{isOpen ? (
										<div className="flex flex-col gap-2 px-3 pb-3">
											{shelf.bare ? null : (
												<ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
													{shelf.items.map((item) => (
														<KeptTile
															key={item.id}
															item={item}
															editing={editing}
															listed={!!kitchen.lineOf(item)}
															onTap={() =>
																editing
																	? kitchen.remove(item)
																	: setAskedId(item.id)
															}
														/>
													))}
													{shelf.pending.map((food) => (
														<AddedTile key={food.name} food={food} />
													))}
												</ul>
											)}
											{shelf.offered.length ? (
												<ul
													aria-label={`more ${shelf.label} to add`}
													className="flex flex-wrap gap-1.5"
												>
													{shelf.offered.map((food) => (
														<li key={food.name}>
															<button
																type="button"
																aria-label={`add ${food.name}`}
																onClick={() => kitchen.keep(food)}
																className="border-foreground/30 text-muted-foreground hover:text-foreground hover:border-input flex min-h-10 items-center gap-1 rounded-md border border-dashed px-2.5 text-sm font-semibold transition-colors"
															>
																<Plus size={12} weight="bold" aria-hidden />
																{food.name}
															</button>
														</li>
													))}
													{shelf.more ? (
														<li>
															<button
																type="button"
																onClick={() =>
																	setFull((now) => new Set(now).add(shelf.id))
																}
																className="text-muted-foreground hover:text-foreground flex min-h-10 items-center gap-1 px-1.5 text-sm font-semibold transition-colors"
															>
																more
																<CaretDownIcon
																	size={12}
																	weight="bold"
																	aria-hidden
																/>
															</button>
														</li>
													) : null}
												</ul>
											) : null}
										</div>
									) : null}
								</section>
							)
						})}
					</section>
				))}

				{/* The catalog's own matches first; what was typed, last. */}
				{toAdd ? (
					<button
						type="button"
						onClick={keepTyped}
						className="border-foreground/40 hover:border-input flex min-h-12 items-center gap-2 rounded-md border border-dashed px-3 text-left text-sm font-semibold"
					>
						<Plus size={16} weight="bold" aria-hidden />
						add &ldquo;{toAdd}&rdquo;
					</button>
				) : null}
			</div>
			{/* The same sheet the pantry opens, under the tile on a wide screen
			    and from the bottom on a phone. */}
			{asked ? (
				<ItemSheet
					anchor={() =>
						document.querySelector(`[data-staples] [data-pantry="${asked.id}"]`)
					}
					title={asked.name}
					initialFocus={() =>
						document.querySelector<HTMLElement>('[data-sheet-done]')
					}
					onClose={() => setAskedId(undefined)}
				>
					<DetailPanel
						key={asked.id}
						item={asked}
						kitchen={kitchen}
						onRemove={() => {
							setAskedId(undefined)
							kitchen.remove(asked)
						}}
					/>
				</ItemSheet>
			) : null}
		</main>
	)
}

// Each shelf's mark, drawn as the tabs' are.
const shelfIcons: Record<PantryShelf['id'], Icon> = {
	fridge: ThermometerColdIcon,
	freezer: SnowflakeIcon,
	sauces: DropIcon,
	dry: GrainsIcon,
	cans: JarIcon,
	spices: PepperIcon,
	other: PackageIcon,
}

function ShelfIcon({
	shelf,
	className,
}: {
	shelf: PantryShelf['id']
	className?: string
}) {
	const Mark = shelfIcons[shelf]

	return <Mark size={20} weight="bold" aria-hidden className={className} />
}

const tileClassName =
	'flex h-full min-h-14 w-full items-center gap-2 rounded-md border p-2 text-left text-sm font-semibold transition-colors'

// A kept food: solid, with what's short and whether it's listed under its
// name. Editing, a cross says a tap takes it off.
function KeptTile({
	item,
	editing,
	listed,
	onTap,
}: {
	item: PantryItem
	editing: boolean
	listed: boolean
	onTap: () => void
}) {
	const out = item.level === 'out'
	const low = item.level === 'low'
	const status = `${out ? 'out' : low ? 'running low' : 'have it'}${listed ? ', on your list' : ''}`

	return (
		<li>
			<button
				type="button"
				data-pantry={item.id}
				aria-label={
					editing
						? `remove ${item.name}`
						: `${item.name}${item.brand ? `, ${item.brand}` : ''}, ${status}`
				}
				onClick={onTap}
				className={cn(tileClassName, 'border-border bg-card hover:bg-muted/40')}
			>
				<FoodPicture
					food={item.name}
					brand={item.brand}
					look={resolveSpriteLook(item.name, item.spriteKey, item.category)}
					className="size-9 shrink-0 [image-rendering:pixelated]"
				/>
				<span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 leading-tight">
					<span className="line-clamp-2 max-w-full break-words">
						{item.name}
					</span>
					{out || low || listed || item.brand ? (
						<span className="flex max-w-full min-w-0 items-center gap-1.5">
							{item.brand ? (
								<span className="text-muted-foreground truncate text-xs font-semibold">
									{item.brand}
								</span>
							) : null}
							{out || low ? (
								<span
									className={cn(
										'rounded-md px-1.5 text-xs leading-5 font-bold',
										out ? 'bg-kitchen-tomato/15' : 'bg-kitchen-yolk/25',
									)}
								>
									{out ? 'out' : 'low'}
								</span>
							) : null}
							{listed ? (
								<span className="text-muted-foreground text-xs font-semibold">
									on list
								</span>
							) : null}
						</span>
					) : null}
				</span>
				{item.frozenAt ? (
					<SnowflakeIcon
						size={14}
						weight="bold"
						aria-hidden
						className="text-muted-foreground shrink-0"
					/>
				) : null}
				{editing ? (
					<X
						size={16}
						weight="bold"
						aria-hidden
						className="text-muted-foreground shrink-0"
					/>
				) : null}
			</button>
		</li>
	)
}

// A food just kept: solid while the server catches up.
function AddedTile({ food }: { food: NewFood }) {
	return (
		<li>
			<span
				aria-label={`${food.name}, added`}
				className={cn(tileClassName, 'border-border bg-card')}
			>
				<PantrySprite
					look={resolveSpriteLook(food.name, null, food.category)}
					className="size-9 shrink-0 [image-rendering:pixelated]"
				/>
				<span className="line-clamp-2 min-w-0 flex-1 leading-tight break-words">
					{food.name}
				</span>
			</span>
		</li>
	)
}
