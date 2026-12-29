import { describe, expect, test } from 'vite-plus/test'
import { render } from 'vitest-browser-react'

import { PantrySprite } from './pantry-sprite'

// A picture that loads with no server behind it.
const photo =
	'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

describe('PantrySprite', () => {
	test("draws the food's photo", async () => {
		const { container } = await render(
			<PantrySprite look={{ key: 'apple', photo }} className="size-6" />,
		)

		await expect
			.poll(() => container.querySelector('img')?.naturalWidth)
			.toBe(1)
		expect(container.querySelector('svg')).toBeNull()
	})

	test('draws a bowl for a food with no photo', async () => {
		const { container } = await render(
			<PantrySprite look={{ key: 'apple' }} className="size-6" />,
		)

		expect(container.querySelector('img')).toBeNull()
		expect(container.querySelector('svg')).not.toBeNull()
	})

	test('draws a bowl when the photo fails, and tries the next one', async () => {
		const { container, rerender } = await render(
			<PantrySprite
				look={{ key: 'apple', photo: 'data:image/png;base64,broken' }}
				className="size-6"
			/>,
		)

		await expect.poll(() => container.querySelector('svg')).not.toBeNull()
		expect(container.querySelector('img')).toBeNull()

		await rerender(
			<PantrySprite look={{ key: 'banana', photo }} className="size-6" />,
		)
		await expect
			.poll(() => container.querySelector('img')?.naturalWidth)
			.toBe(1)
	})
})
