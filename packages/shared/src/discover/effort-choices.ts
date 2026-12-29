import type { FoundRecipe } from '@/lib/discover/server'

import type { PartCount } from '../assistant/meal-parts'

type Asked = Pick<FoundRecipe, 'stock' | 'effort' | 'totalMinutes'>

// How many of a recipe's foods the kitchen lacks, when it is known.
export const toBuy = ({ stock }: Pick<FoundRecipe, 'stock'>) =>
	stock && stock.total - stock.have

// A dinner for a night with little time.
export const quickMinutes = 30

// What a cook is up for, least first, each by what a recipe says of itself. A
// recipe that doesn't say fits none of them.
const choices = {
	'all home': (recipe) => toBuy(recipe) === 0,
	'a few to buy': (recipe) => (toBuy(recipe) ?? Infinity) <= 3,
	'30 minutes': ({ totalMinutes }) =>
		!!totalMinutes && totalMinutes <= quickMinutes,
	'an hour': ({ totalMinutes }) => !!totalMinutes && totalMinutes <= 60,
	'few ingredients': ({ effort }) => !!effort?.foods && effort.foods <= 8,
	// At least half of it is waiting.
	'hands off': ({ effort }) =>
		!!effort?.waitingMinutes &&
		effort.activeMinutes !== undefined &&
		effort.waitingMinutes >= effort.activeMinutes,
	'freezes well': ({ effort }) => effort?.keeps.freezes ?? false,
} satisfies Record<string, (recipe: Asked) => boolean>

export type EffortChoice = keyof typeof choices

const isChoice = (name: string): name is EffortChoice => name in choices

// Whether a recipe asks no more than any one of the choices picked.
export const fitsEffort = (recipe: Asked, picked: readonly string[]) =>
	picked.length === 0 ||
	picked.some((name) => isChoice(name) && choices[name](recipe))

// The longest any of the choices picked allows, for the server to look through
// every recipe by; nothing when one of them isn't about time.
export function minutesOf(picked: readonly string[]) {
	const limits = picked.map((name) =>
		name === '30 minutes' ? quickMinutes : name === 'an hour' ? 60 : Infinity,
	)

	const most = Math.max(...limits)

	return limits.length && Number.isFinite(most) ? most : undefined
}

// Every choice, with how many of these recipes fit it.
export const countEfforts = (recipes: readonly Asked[]): PartCount[] =>
	Object.entries(choices).map(([name, fits]) => ({
		name,
		sprite: '',
		count: recipes.filter(fits).length,
	}))
