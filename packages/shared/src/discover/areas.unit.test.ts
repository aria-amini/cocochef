import { cuisineParts } from '@cocochef/shared/assistant/meal-parts'
import { cuisineAreas, cuisinesIn } from '@cocochef/shared/discover/areas'
import { expect, test } from 'vite-plus/test'

const counted = (counts: Record<string, number>) =>
	cuisineParts.map(({ name, sprite, region, flag }) => ({
		name,
		sprite,
		region,
		flag,
		count: counts[name] ?? 0,
	}))

test('an area holds every region in it, and keeps countries with few recipes for more', () => {
	const areas = cuisineAreas(
		counted({
			'north american': 4000,
			american: 4000,
			'north african': 80,
			moroccan: 79,
			'west african': 5,
			nigerian: 5,
		}),
	)

	expect(
		areas.map(({ name, countries, more }) => [
			name,
			countries.map((country) => country.name),
			more.map((country) => country.name),
		]),
	).toEqual([
		['african', ['moroccan'], ['nigerian']],
		['north american', ['american'], []],
	])
	expect(cuisinesIn('african')).toContain('west african')
	expect(cuisinesIn('moroccan')).toEqual(['moroccan'])
})

test('every region an area names is one recipes are tagged with', () => {
	const regions = new Set(
		cuisineParts.filter(({ region }) => !region).map(({ name }) => name),
	)

	const inAreas = cuisineAreas(
		[...regions].map((name) => ({ name, sprite: '', count: 1 })),
	).flatMap(({ name }) => cuisinesIn(name))

	expect(inAreas.filter((name) => !regions.has(name))).toEqual([])
})
