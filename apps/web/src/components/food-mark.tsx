import type { useFoodSays } from '@cocochef/shared/recipes/use-readiness'
import type { RecipeShop } from '@cocochef/shared/recipes/use-recipe-shop'
import {
	CheckIcon,
	MinusIcon,
	ShoppingCartIcon,
	XIcon,
} from '@phosphor-icons/react'

import { RecipeMenu } from '@/components/recipe-menu'

const looks = {
	home: { mark: CheckIcon, tone: 'good', says: 'you have it' },
	carted: { mark: CheckIcon, tone: 'good', says: 'in your cart' },
	listed: { mark: ShoppingCartIcon, tone: 'quiet', says: 'on your list' },
	missing: { mark: XIcon, tone: 'bad', says: 'missing' },
	skipped: { mark: MinusIcon, tone: 'quiet', says: 'leaving it out' },
} as const

// Whether a recipe's food is here, to be read and not ticked: a check once it's
// home or in the cart, a cart while it's on the list, a red cross when it's
// neither. A tap offers to say otherwise.
export function FoodMark({
	row,
	says,
}: {
	row: RecipeShop['rows'][number]
	says: ReturnType<typeof useFoodSays>
}) {
	const state = says.stateOf(row)
	const look = looks[state]

	const have = {
		key: 'have',
		label: 'i have it',
		icon: CheckIcon,
		onSelect: () => void says.have(row),
	}

	const buy = {
		key: 'buy',
		label: 'add to my list',
		icon: ShoppingCartIcon,
		onSelect: () => void says.buy(row),
	}

	const out = {
		key: 'out',
		label: "i'm out of it",
		icon: XIcon,
		onSelect: () => void says.ranOut(row),
	}

	const unlist = {
		key: 'unlist',
		label: 'take off my list',
		icon: XIcon,
		onSelect: () => void says.unlist(row),
	}

	const skip = {
		key: 'skip',
		label: 'leave it out',
		icon: MinusIcon,
		onSelect: () => void says.skip(row),
	}

	const items = {
		home: [out],
		carted: [unlist],
		listed: [unlist],
		missing: says.started ? [have, buy, skip] : [have, buy],
		skipped: [have, buy],
	}[state]

	return (
		<RecipeMenu
			label={`${row.name}: ${look.says}`}
			mark={look.mark}
			tone={look.tone}
			items={items.map((item) => ({ ...item, disabled: says.saving(row) }))}
		/>
	)
}
