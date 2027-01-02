import { expect, test } from '@playwright/test'

test('a visitor gets to cook without signing in, whichever page they ask for', async ({
	page,
}) => {
	await page.goto('/')
	await expect(
		page.getByRole('heading', { name: 'home', exact: true }),
	).toBeAttached()
	await expect(page).not.toHaveURL(/\/auth/)

	// An old link too.
	await page.goto('/kitchen/bulk?cat=fruit')
	await expect(page).toHaveURL(/\/pantry/)
})
