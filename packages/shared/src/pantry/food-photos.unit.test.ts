import { expect, test } from 'vite-plus/test'

import { foodPhoto } from './food-photos'

const photoOf = (name: string) =>
	`https://www.themealdb.com/images/ingredients/${encodeURIComponent(name)}.png/medium`

test.each([
	// The food is what the name ends on: broth, not chicken.
	['chicken broth', 'Chicken Stock'],
	['chicken', 'Chicken'],
	['carrots', 'Carrots'],
	['garlic', 'Garlic'],
	['garlic powder', 'Garlic Powder'],
])('shows %s as %s', (food, photo) => {
	expect(foodPhoto(food)).toBe(photoOf(photo))
})
