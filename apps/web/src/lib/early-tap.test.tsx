import { expect, test } from 'vite-plus/test'

import { keepEarlyTap } from './early-tap'

test('answers taps from before the page started once, however many there were', async () => {
	const script = document.createElement('script')

	script.textContent = keepEarlyTap
	document.head.append(script)

	const button = document.createElement('button')

	document.body.append(button)
	button.click()
	button.click()
	await new Promise((resolve) => setTimeout(resolve, 50))

	let answered = 0

	button.addEventListener('click', () => answered++)
	// What React does to a button as it starts it.
	Object.assign(button, { __reactProps$test: {} })
	await new Promise((resolve) => setTimeout(resolve, 100))

	expect(answered).toBe(1)
	button.remove()
})
