import { expect, test } from '@playwright/test'

test('a visitor meets the sign in page, whichever page they ask for', async ({
	page,
}) => {
	const signIn = page.getByRole('heading', { name: 'cocochef' })

	await page.goto('/')
	await expect(signIn).toBeVisible()
	await expect(page).toHaveURL(/\/auth\/login/)

	// An old link too.
	await page.goto('/kitchen/bulk?cat=fruit')
	await expect(signIn).toBeVisible()
	await expect(page).toHaveURL(/\/auth\/login/)
})
