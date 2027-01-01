import { expect, test } from 'vite-plus/test'

import { countriesShown } from './ideas'

const part = (name: string) => ({ name, count: 1, sprite: '', flag: 'xx' })

const cravings = ['indian', 'italian', 'greek', 'thai'].map((name) => ({
	part: part(name),
	photo: `${name}.jpg`,
}))

const shown = (picked?: string) =>
	countriesShown({
		cravings,
		cuisines: [part('thai'), part('peruvian')],
		picked,
		pickedPhoto: 'dish.jpg',
		room: 3,
	}).map((country) => [country.part.name, country.photo])

test('the country picked is always in sight, in the room there is', () => {
	const first = [
		['indian', 'indian.jpg'],
		['italian', 'italian.jpg'],
		['greek', 'greek.jpg'],
	]

	expect(shown()).toEqual(first)
	expect(shown('greek')).toEqual(first)

	expect(shown('peruvian')).toEqual([
		['peruvian', 'dish.jpg'],
		...first.slice(0, 2),
	])

	// An area is no country, but leads by its own name.
	expect(shown('african')[0]).toEqual(['african', 'dish.jpg'])
})
