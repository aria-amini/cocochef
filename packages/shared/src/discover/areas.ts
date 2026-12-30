import type { PartCount } from '../assistant/meal-parts'

// The world as someone hungry thinks of it: "african", not which corner of it.
// Each is one or more of the regions recipes are tagged with. Central Asia and
// Oceania have next to nothing, so they are only found by searching.
const areas: readonly { name: string; regions: readonly string[] }[] = [
	{
		name: 'european',
		regions: [
			'southern european',
			'western european',
			'eastern european',
			'nordic',
			'balkan',
		],
	},
	{ name: 'east asian', regions: ['east asian'] },
	{ name: 'southeast asian', regions: ['southeast asian'] },
	{ name: 'south asian', regions: ['south asian'] },
	{ name: 'latin & caribbean', regions: ['latin american', 'caribbean'] },
	{ name: 'middle eastern', regions: ['middle eastern'] },
	{
		name: 'african',
		regions: [
			'north african',
			'west african',
			'east african',
			'central african',
			'southern african',
		],
	},
	{ name: 'north american', regions: ['north american'] },
]

// What recipes from an area, or a country, are tagged with.
export const cuisinesIn = (name: string): readonly string[] =>
	areas.find((area) => area.name === name)?.regions ?? [name]

// A country with fewer than one recipe for this many of the biggest's waits
// behind "more": at 20,000 recipes, that is those with under about twenty.
const nicheBy = 200

// `countries` are the ones worth naming, and `more` the rest with a recipe, each
// the most cooked first.
export type Area = { name: string; countries: PartCount[]; more: PartCount[] }

export function cuisineAreas(cuisines: readonly PartCount[]): Area[] {
	const enough = Math.max(0, ...cuisines.map(({ count }) => count)) / nicheBy

	return areas.flatMap(({ name, regions }) => {
		const cooked = cuisines
			.filter((part) => part.count > 0)
			.sort((a, b) => b.count - a.count)

		if (!cooked.some((part) => regions.includes(part.name))) return []

		const inside = cooked.filter(
			({ region }) => region !== undefined && regions.includes(region),
		)

		return [
			{
				name,
				countries: inside.filter(({ count }) => count >= enough),
				more: inside.filter(({ count }) => count < enough),
			},
		]
	})
}
