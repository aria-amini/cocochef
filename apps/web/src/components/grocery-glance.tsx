import { shelved } from '@cocochef/shared/groceries/aisles'
import {
	byRecipe,
	useSorting,
} from '@cocochef/shared/groceries/use-grocery-list'
import {
	kept,
	type useNextGrocery,
} from '@cocochef/shared/groceries/use-next-grocery'
import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import { fridgeUsuals } from '@cocochef/shared/pantry/shelves'
import { resolveSpriteLook } from '@cocochef/shared/pantry/sprites'
import { stockFood } from '@cocochef/shared/pantry/use-kitchen'
import { lineCompletion } from '@cocochef/shared/recipes/line-completion'
import { CaretRightIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { Link, useRouter } from '@tanstack/react-router'
import { lazy, Suspense, useState } from 'react'

import { FoodPicture } from '@/components/food-picture'
import { EditLine } from '@/components/grocery-edit-line'
import { GroceryLine } from '@/components/grocery-line'
import { IngredientCombobox } from '@/components/ingredient-combobox'
import {
	foodsToCook,
	type KitchenFood,
	KitchenFoods,
} from '@/components/kitchen-glance'
import { MoreLink, PageSection } from '@/components/page-section'
import { SortSwitch } from '@/components/sort-switch'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils/ui'

type Groceries = ReturnType<typeof useNextGrocery>

type Props = {
	groceries: Groceries
	foods: readonly KitchenFood[]
}

type Open = (food: KitchenFood, from: Element) => void

// Its details come with the first food opened.
const FoodSheet = lazy(async () => ({
	default: (await import('@/components/food-sheet')).FoodSheet,
}))

// What home keeps beside the dinners: the list, once there's anything on it,
// and until then the food at home. Wide, there's room to
// use both in place and to switch between them; on a phone it is a row
// to see, and all of it is a tap away.
export function GroceryGlance({
	beside = false,
	foods,
	...props
}: Omit<Props, 'foods'> & {
	foods: readonly KitchenFood[]
	// Next to tonight's dinner, whose own button leads.
	beside?: boolean
}) {
	const toCook = foodsToCook(foods)
	const [opened, setOpened] = useState<{ id: string; from: Element }>()

	const open: Open = (food, from) => setOpened({ id: food.id, from })

	return (
		<>
			<div className="lg:hidden">
				<GlanceRow beside={beside} foods={toCook} onOpen={open} {...props} />
			</div>
			<div className="hidden lg:block">
				<GlancePanel beside={beside} foods={toCook} onOpen={open} {...props} />
			</div>
			{opened ? (
				<Suspense>
					<FoodSheet
						key={opened.id}
						{...opened}
						waiting={props.groceries.waiting}
						onClose={() => setOpened(undefined)}
					/>
				</Suspense>
			) : null}
		</>
	)
}

type Shown = Omit<Props, 'foods'> & {
	foods: ReturnType<typeof foodsToCook>
	onOpen: Open
}

// One row on a phone.
const places = 4

function GlanceRow({
	beside,
	groceries,
	foods,
	onOpen,
}: Shown & { beside: boolean }) {
	const { soon, rest } = foods

	const kitchen =
		(beside || !groceries.total) && (soon.length || rest.length) ? (
			<PageSection
				title={soon.length ? 'use these soon' : 'in your kitchen'}
				end={<MoreLink to="/pantry">all</MoreLink>}
			>
				<ul className="grid grid-cols-4 gap-2">
					<KitchenFoods
						foods={(soon.length ? soon : rest).slice(0, places)}
						timed={soon.length > 0}
						onOpen={onOpen}
					/>
				</ul>
			</PageSection>
		) : null

	return (
		<div className="flex flex-col gap-7">
			{kitchen}
			{groceries.total || !kitchen ? (
				<GroceryCard groceries={groceries} />
			) : null}
		</div>
	)
}

// Under its heading, so it starts level with the card beside it.
const cardClassName = 'bg-card border-border rounded-xl border py-4'

// The list on a card of its own. It leads home while tonight's food is still to
// buy, with more of it in sight.
export function GroceryCard({
	groceries,
	leads = false,
}: {
	groceries: Groceries
	leads?: boolean
}) {
	const { waiting } = groceries

	return (
		<PageSection
			title="groceries"
			end={
				waiting.length ? (
					<MoreLink to="/groceries">{waiting.length} to buy</MoreLink>
				) : null
			}
		>
			<div className={cardClassName}>
				<GroceryPanel
					groceries={groceries}
					rows={leads ? leadRows : { phone: 3, wide: 3 }}
					editable={leads}
					second={!leads}
				/>
			</div>
		</PageSection>
	)
}

// How much of the list shows, on a phone and wide.
type Rows = { phone: number; wide: number }

const leadRows = { phone: 5, wide: 8 }

// As much of the list as fits beside the dinners.
const besideRows = { phone: 5, wide: 7 }

// Foods to a row.
const across = 4

type Side = 'kitchen' | 'groceries'

function GlancePanel({
	beside,
	foods,
	onOpen,
	...list
}: Shown & { beside: boolean }) {
	const { waiting, total } = list.groceries
	const [picked, setPicked] = useState<Side>()

	// Dinner beside it is shopped for, so what is home matters more than the list.
	const side = picked ?? (total && !beside ? 'groceries' : 'kitchen')

	const tab = (name: Side, words: string) => (
		<button
			type="button"
			aria-pressed={side === name}
			onClick={() => setPicked(name)}
			className={cn(
				'-my-1 min-h-9 border-b-2 text-xl font-bold transition-colors',
				side === name
					? 'border-foreground'
					: 'text-muted-foreground hover:text-foreground border-transparent',
			)}
		>
			{words}
		</button>
	)

	return (
		<section
			aria-label={side === 'kitchen' ? 'in your kitchen' : 'groceries'}
			className="flex flex-col gap-3"
		>
			<div className="flex min-h-7 items-center gap-5">
				{tab('kitchen', 'kitchen')}
				{tab('groceries', 'groceries')}
				<span className="ml-auto">
					{side === 'kitchen' ? (
						<MoreLink to="/pantry">all</MoreLink>
					) : waiting.length ? (
						<span className="text-muted-foreground font-semibold">
							{waiting.length} to buy
						</span>
					) : null}
				</span>
			</div>
			<div className={cardClassName}>
				{side === 'kitchen' ? (
					<KitchenPanel foods={foods} onOpen={onOpen} />
				) : (
					<GroceryPanel second={beside} rows={besideRows} {...list} />
				)}
			</div>
		</section>
	)
}

// The food at home, and a box to put in more.
function KitchenPanel({ foods, onOpen }: Pick<Shown, 'foods' | 'onOpen'>) {
	const router = useRouter()
	const refresh = () => router.invalidate({ sync: true })
	// Put in from here, latest first, and shown ahead of the rest.
	const [added, setAdded] = useState<string[]>([])

	// On their way in, so not offered again.
	const [tapped, setTapped] = useState<ReadonlySet<string>>(() => new Set())

	const soon = foods.soon.slice(0, across)

	const rest = [
		...added.flatMap((name) =>
			foods.all.filter((food) => food.name === name && !soon.includes(food)),
		),
		...foods.rest.filter((food) => !added.includes(food.name)),
	]

	async function add(text: string) {
		setTapped((now) => new Set(now).add(text))

		const name = await stockFood(text, refresh)

		if (name)
			setAdded((now) => [name, ...now.filter((other) => other !== name)])

		setTapped((now) => new Set([...now].filter((other) => other !== text)))
	}

	// What most kitchens have, offered while this one is close to empty.
	const offered =
		foods.all.length < fridgeUsuals.length
			? fridgeUsuals.filter(
					(name) =>
						!tapped.has(name) && !foods.all.some((food) => food.name === name),
				)
			: []

	return (
		<>
			<AddField
				label="add to your kitchen"
				placeholder="add what you have…"
				onAdd={(text) => void add(text)}
			/>
			{soon.length ? (
				<>
					<h3 className="mt-4 mb-2 px-4 font-sans text-sm font-semibold">
						use soon
					</h3>
					<ul className="grid grid-cols-4 gap-x-2 px-4">
						<KitchenFoods foods={soon} timed onOpen={onOpen} />
					</ul>
				</>
			) : null}
			{soon.length && rest.length ? (
				<h3 className="mt-5 -mb-2 px-4 font-sans text-sm font-semibold">
					also at home
				</h3>
			) : null}
			{rest.length ? (
				<ul className="mt-4 grid grid-cols-4 gap-x-2 gap-y-4 px-4">
					<KitchenFoods
						foods={rest.slice(0, across * (soon.length ? 2 : 3))}
						onOpen={onOpen}
					/>
				</ul>
			) : null}
			{offered.length ? (
				<ul className="mt-4 flex flex-wrap gap-2 px-4">
					{offered.map((food) => (
						<li key={food}>
							<Button
								variant="ghosted"
								aria-label={`add ${food} to your kitchen`}
								onClick={() => void add(food)}
							>
								<FoodPicture
									food={food}
									brand={null}
									look={resolveSpriteLook(food)}
									className="size-6"
								/>
								{food}
							</Button>
						</li>
					))}
				</ul>
			) : null}
		</>
	)
}

function GroceryPanel({
	groceries,
	rows,
	second,
	editable = false,
}: {
	groceries: Groceries
	rows: Rows
	// Something else on home comes first, and has the solid button.
	second: boolean
	// It leads, with room to sort it and to change a line in place, as on the
	// list's own page.
	editable?: boolean
}) {
	const [editing, setEditing] = useState<string>()
	const { sortable, sorting, setSorting } = useSorting(groceries.lines)
	const forRecipes = editable && sorting === 'recipe'
	const { waiting, inCart } = groceries
	const router = useRouter()
	const [ending, setEnding] = useState(false)

	// What was ticked here stays where it was, to take back.
	const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set())

	async function check(id: string, checked: boolean) {
		setTicked((now) => new Set(now).add(id))
		await groceries.tick(id, checked)
		// Saved, it can turn out to be another page's line, read back as that.
		setTicked((now) => new Set(now).add(kept(id)))
	}

	// What was ticked before comes last, so it never keeps food still to buy off
	// the card.
	const done = (line: (typeof inCart)[number]) =>
		line.inCart && !ticked.has(line.id)

	const inOrder = forRecipes
		? byRecipe(groceries.lines).flatMap((group) => group.items)
		: groceries.lines

	const lines = [
		...inOrder.filter((line) => !done(line)),
		...inOrder.filter(done),
	]

	const shown = lines.slice(0, rows.wide)

	const groups = forRecipes
		? byRecipe(shown)
		: shelved(shown).map(({ category, items }) => ({
				key: category,
				label: pantryCategoryLabels[category],
				items,
			}))

	const onPhone = new Set(lines.slice(0, rows.phone).map((line) => line.id))

	const more = (shown: number, className: string) =>
		lines.length > shown ? (
			<Link
				to="/groceries"
				className={cn(
					'text-secondary-foreground hover:text-foreground mx-4 min-h-11 items-center gap-1 font-semibold transition-colors',
					className,
				)}
			>
				{lines.length - shown} more
				<CaretRightIcon size={14} weight="bold" aria-hidden />
			</Link>
		) : null

	return (
		<>
			<AddField
				label="add to your list"
				placeholder="add milk, eggs…"
				onAdd={(text) => void groceries.add(text)}
			/>
			{lines.length ? (
				<>
					{editable && sortable ? (
						<div className="mt-2 -mb-2">
							<SortSwitch sorting={sorting} onSort={setSorting} />
						</div>
					) : null}
					<div className="px-4">
						{groups.map(({ key, label, items }) => {
							const under = items.filter((line) => !onPhone.has(line.id))

							return (
								<section
									key={key}
									aria-label={label}
									className={cn(
										'pt-4',
										under.length === items.length && 'hidden lg:block',
									)}
								>
									<h3 className="text-muted-foreground truncate font-sans text-sm font-semibold lowercase">
										{label}
									</h3>
									<ul className="divide-border divide-y">
										{items.map((line) => (
											<li
												key={line.id}
												className={cn(
													'flex items-center',
													under.includes(line) && 'hidden lg:flex',
												)}
											>
												<div className="min-w-0 flex-1">
													{editing === line.id ? (
														<EditLine
															small
															item={line}
															checked={line.inCart}
															onChange={(text) =>
																void groceries.rename(line.id, text)
															}
															onCheck={(checked) => check(line.id, checked)}
															onDone={() => setEditing(undefined)}
														/>
													) : (
														<GroceryLine
															small
															id={`home-tick-${line.id}`}
															item={line}
															checked={line.inCart}
															sayFor={false}
															onCheck={(checked) => check(line.id, checked)}
															{...(editable && {
																onEdit: () => setEditing(line.id),
															})}
														/>
													)}
												</div>
												<Button
													variant="ghost"
													size="icon-sm"
													className="-mr-2"
													aria-label={`remove ${line.text}`}
													onClick={() => groceries.remove(line)}
												>
													<XIcon weight="bold" aria-hidden />
												</Button>
											</li>
										))}
									</ul>
								</section>
							)
						})}
					</div>
					{more(rows.phone, 'flex lg:hidden')}
					{more(rows.wide, 'hidden lg:flex')}
				</>
			) : null}
			{inCart.length ? (
				<div className="mt-3 flex justify-end px-4">
					<Button
						variant={second || waiting.length ? 'outline' : 'default'}
						size="sm"
						disabled={ending}
						onClick={() => {
							setEnding(true)
							void groceries
								.finish(() => router.invalidate({ sync: true }))
								.finally(() => setEnding(false))
						}}
					>
						clear {inCart.length} ticked
					</Button>
				</div>
			) : null}
		</>
	)
}

function AddField({
	label,
	placeholder,
	onAdd,
}: {
	label: string
	placeholder: string
	onAdd: (text: string) => void
}) {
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
					name="food"
					label={label}
					placeholder={placeholder}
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
