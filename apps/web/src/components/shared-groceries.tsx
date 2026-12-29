import { shelved } from '@cocochef/shared/groceries/aisles'
import { pantryNameOf } from '@cocochef/shared/groceries/list'
import { pantryCategoryLabels } from '@cocochef/shared/pantry/model'
import { ingredientItemLook } from '@cocochef/shared/pantry/sprites'

import { WithBrand } from '@/components/brand-field'
import { PageTitle } from '@/components/page'
import { PantrySprite } from '@/components/pantry-sprite'
import type { readGroceriesAt } from '@/lib/groceries/server'
import { cn } from '@/lib/utils/ui'

type SharedList = NonNullable<Awaited<ReturnType<typeof readGroceriesAt>>>

type SharedItem = SharedList['items'][number]

// Someone's grocery list, as a link they sent shows it: by aisle, what's
// already in their cart last, and nothing to tick or change.
export function SharedGroceries({ list }: { list: SharedList }) {
	const toFind = list.items.filter((item) => !item.inCart)
	const inCart = list.items.filter((item) => item.inCart)

	return (
		<main className="bg-background text-foreground min-h-dvh min-w-0 flex-1 p-6 md:p-10">
			<div className="mx-auto flex max-w-3xl flex-col gap-5">
				<header className="flex flex-col gap-1">
					<h1 className="text-2xl font-bold">
						{list.displayName}&apos;s groceries
					</h1>
					<p className="text-muted-foreground text-sm font-semibold">
						{list.items.length
							? `${toFind.length} to buy${inCart.length ? `, ${inCart.length} in the cart` : ''}`
							: 'nothing on the list right now'}
					</p>
				</header>
				{shelved(toFind).map(({ category, items }) => (
					<Aisle
						key={category}
						label={pantryCategoryLabels[category]}
						items={items}
					/>
				))}
				{inCart.length ? (
					<Aisle label="in the cart" items={inCart} done />
				) : null}
				<p className="text-muted-foreground text-sm">
					shared from cocochef. this list is read-only, and it stops working
					when {list.displayName} stops sharing it.
				</p>
			</div>
		</main>
	)
}

function Aisle({
	label,
	items,
	done = false,
}: {
	label: string
	items: SharedItem[]
	done?: boolean
}) {
	return (
		<section aria-label={label} className="flex flex-col gap-1">
			<h2 className="text-muted-foreground flex min-h-8 items-center text-sm font-bold">
				{label}
			</h2>
			<ul className="bg-card border-border divide-border divide-y overflow-hidden rounded-xl border">
				{items.map((item) => {
					const look = ingredientItemLook(pantryNameOf(item.text))

					return (
						<li
							key={item.id}
							className="flex min-h-13 items-center gap-3 px-4 py-2"
						>
							<span className="flex size-7 shrink-0 items-center justify-center">
								{look ? <PantrySprite look={look} className="size-7" /> : null}
							</span>
							<span
								className={cn(
									'min-w-0 flex-1 text-lg',
									done && 'text-muted-foreground line-through',
								)}
							>
								<WithBrand name={item.text} brand={item.brand} />
							</span>
						</li>
					)
				})}
			</ul>
		</section>
	)
}

// A stopped link and a made-up one, alike: nothing says a list was ever here.
export function SharedGroceriesGone() {
	return (
		<main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start gap-4 p-6 md:p-10">
			<PageTitle>this list isn&apos;t shared</PageTitle>
			<p className="text-muted-foreground max-w-lg">
				the link may have been stopped. ask whoever sent it for a new one.
			</p>
		</main>
	)
}
