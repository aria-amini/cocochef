import {
	coursesOf,
	cuisineTag,
	type MealTags,
	proteinTag,
	temperatureOf,
} from '@/lib/assistant/meal-parts'

type RecipeTag = {
	kind: 'place' | 'course' | 'temperature' | 'protein' | 'diet'
	name: string
	flag?: string | undefined
	// One of the two that say the most, for where there's little room.
	telling: boolean
}

// How much each tells recipes apart: what one can or can't eat, then what it
// is built on, then where it is from.
const ranks = ['diet', 'protein', 'place', 'course', 'temperature'] as const

// A recipe's kind at a glance, in the order it reads: where it is from, as
// closely as known (a country with its flag, or a region alone); what kind of
// dish it is, unless it is the usual entree; how it is eaten; what it is
// built on; and whether it is vegan, or meat-free unless what it is built on
// says so already.
export function recipeTags({
	title,
	tags,
	vegetarian,
	vegan = false,
	withTemperature = false,
}: {
	title: string
	tags: MealTags | null | undefined
	vegetarian: boolean
	vegan?: boolean | undefined
	withTemperature?: boolean
}): RecipeTag[] {
	const place = cuisineTag(tags?.cuisines ?? [])
	const protein = proteinTag(tags?.proteins ?? [])
	const temperature = withTemperature ? temperatureOf(title) : undefined

	const diet = vegan
		? 'vegan'
		: vegetarian && !tags?.proteins.includes('vegetarian')
			? 'vegetarian'
			: undefined

	const shown: Omit<RecipeTag, 'telling'>[] = [
		...(place
			? [{ kind: 'place' as const, name: place.name, flag: place.flag }]
			: []),
		...coursesOf(title)
			.filter((course) => course !== 'entree')
			.map((name) => ({ kind: 'course' as const, name })),
		...(temperature
			? [{ kind: 'temperature' as const, name: temperature }]
			: []),
		...(protein ? [{ kind: 'protein' as const, name: protein }] : []),
		...(diet ? [{ kind: 'diet' as const, name: diet }] : []),
	]

	const telling = new Set(
		[...shown]
			.sort((a, b) => ranks.indexOf(a.kind) - ranks.indexOf(b.kind))
			.slice(0, 2),
	)

	return shown.map((tag) => ({ ...tag, telling: telling.has(tag) }))
}
