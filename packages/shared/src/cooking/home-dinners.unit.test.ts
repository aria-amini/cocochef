import { expect, test } from 'vite-plus/test'

import { homeDinners } from './home-dinners'

type Cooking = NonNullable<Parameters<typeof homeDinners>[0]>

type Plan = Parameters<typeof homeDinners>[1][number]

const plan = (recipeId: string): Plan => ({
	recipeId,
	title: recipeId,
	imageUrl: null,
	sourceUrl: null,
	siteName: undefined,
	ingredients: [],
	steps: [],
	skipped: [],
	plannedAt: new Date(0),
	cooking: false,
})

const cooking: Cooking = {
	recipeId: 'soup',
	title: 'soup',
	imageUrl: null,
	sourceUrl: null,
	siteName: undefined,
	step: 'stir',
	next: null,
	on: 1,
	steps: 2,
	minutesIn: 0,
}

test('one dinner leads, and several are all alike', () => {
	const [soup, rice] = [plan('soup'), plan('rice')]

	expect(homeDinners(null, [])).toMatchObject({ any: false, started: [] })
	expect(homeDinners(null, [soup])).toMatchObject({ lead: soup, rest: [] })

	expect(homeDinners(null, [soup, rice])).toMatchObject({
		lead: undefined,
		rest: [soup, rice],
	})
})

test('a recipe on the stove leads, planned or not', () => {
	const [soup, rice] = [plan('soup'), plan('rice')]

	expect(homeDinners(cooking, [soup])).toMatchObject({
		cooking,
		cookingPlan: soup,
		rest: [],
	})

	// Never planned, it has the big card and the plans follow.
	expect(homeDinners(cooking, [rice])).toMatchObject({
		cooking,
		cookingPlan: undefined,
		rest: [rice],
	})

	// Among several, it is one of them, and none of them is offered again.
	expect(homeDinners(cooking, [rice, soup])).toMatchObject({
		cooking: undefined,
		rest: [rice, soup],
		started: expect.arrayContaining(['soup', 'rice']),
	})
})
