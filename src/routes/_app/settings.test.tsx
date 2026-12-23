import { getAuthMocks, setMockSessionError } from '@tests/support/mocks/browser'
import { renderRoute } from '@tests/support/render/route'
import { describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser'

const transfer = vi.hoisted(() => ({
	exported: vi.fn(),
	imported: vi.fn(),
}))

vi.mock('@/lib/recipes/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/recipes/server')>()),
	exportRecipes: transfer.exported,
	importRecipes: transfer.imported,
}))

vi.mock('@/lib/s3', () => ({
	getAvatarUrl: async ({ data }: { data: { image?: string | null } }) =>
		data.image || undefined,
	getAvatarUploadUrl: vi.fn(),
}))

vi.mock('@/lib/sharing/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/sharing/server')>()),
	getMySharingProfile: async () => null,
}))

describe('settings account states', () => {
	test('offers sign-in instead of upload controls without a session', async () => {
		const { screen } = await renderRoute({ path: '/settings' })
		await expect
			.element(
				screen
					.getByRole('main')
					.getByRole('link', { name: 'sign in', exact: true }),
			)
			.toBeVisible()
		await expect
			.element(screen.getByLabelText('change photo'))
			.not.toBeInTheDocument()
	})
	test('offers a retry instead of sign-in when the session lookup fails', async () => {
		const { screen } = await renderRoute({
			path: '/settings',
			setup: () => setMockSessionError(new Error('network down')),
		})

		await expect.element(screen.getByRole('alert')).toBeVisible()
		await expect
			.element(
				screen
					.getByRole('main')
					.getByRole('link', { name: 'sign in', exact: true }),
			)
			.not.toBeInTheDocument()

		const { refetchSession } = getAuthMocks()
		refetchSession.mockClear()

		await screen.getByRole('button', { name: 'try again' }).click()
		expect(refetchSession).toHaveBeenCalledTimes(1)
	})

	test('loads the existing avatar for a registered account', async () => {
		const { screen } = await renderRoute({
			path: '/settings',
			session: {
				user: {
					id: 'cook',
					name: 'Cook',
					email: 'cook@example.com',
					image: '/sprites/pantry/apple.png',
				},
				session: { id: 'cook-session', token: 'token' },
			},
		})

		await expect
			.element(screen.getByRole('img', { name: 'Profile avatar' }))
			.toHaveAttribute('src', '/sprites/pantry/apple.png')
		await expect.element(screen.getByLabelText('change photo')).toBeVisible()
	})

	test('keeps public sharing settings on the same page as the photo', async () => {
		const { screen } = await renderRoute({
			path: '/settings',
			session: {
				user: { id: 'cook', name: 'Cook', email: 'cook@example.com' },
				session: { id: 'cook-session', token: 'token' },
			},
		})

		await expect
			.element(screen.getByRole('heading', { name: 'settings' }))
			.toBeVisible()
		await expect.element(screen.getByLabelText('change photo')).toBeVisible()
		// Without a page yet, it starts from the account's own name.
		await expect
			.element(screen.getByRole('textbox', { name: 'name on your page' }))
			.toHaveValue('Cook')
		await expect
			.element(screen.getByRole('textbox', { name: 'your link' }))
			.toHaveValue('cook')
		await expect
			.element(screen.getByRole('button', { name: 'set up my page' }))
			.toBeVisible()
		await expect
			.element(screen.getByRole('checkbox', { name: /publish/ }))
			.not.toBeInTheDocument()
	})

	test('changes the account name in place', async () => {
		const { updateUser } = getAuthMocks()
		updateUser.mockClear()

		const { screen } = await renderRoute({
			path: '/settings',
			session: {
				user: { id: 'cook', name: 'Cook', email: 'cook@example.com' },
				session: { id: 'cook-session', token: 'token' },
			},
		})

		await screen.getByRole('button', { name: 'edit name' }).click()
		const field = screen.getByRole('textbox', { name: 'your name' })

		await expect.element(field).toHaveFocus()
		await field.fill('Head Cook')
		await userEvent.keyboard('{Enter}')
		await expect
			.poll(() => updateUser.mock.calls[0])
			.toEqual([{ name: 'Head Cook' }])
		await expect.element(field).not.toBeInTheDocument()
	})

	test('deletes the account only once it is confirmed', async () => {
		const { deleteUser } = getAuthMocks()
		deleteUser.mockClear()

		const { screen } = await renderRoute({
			path: '/settings',
			session: {
				user: { id: 'cook', name: 'Cook', email: 'cook@example.com' },
				session: { id: 'cook-session', token: 'token' },
			},
		})

		await screen.getByRole('button', { name: 'delete account' }).click()
		await screen.getByRole('button', { name: 'keep it' }).click()
		await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
		expect(deleteUser).not.toHaveBeenCalled()

		await screen.getByRole('button', { name: 'delete account' }).click()
		await screen
			.getByRole('dialog')
			.getByRole('button', { name: 'delete account' })
			.click()
		await expect.poll(() => deleteUser.mock.calls.length).toBe(1)
		await expect
			.element(screen.getByText("couldn't delete your account — try again"))
			.toBeVisible()
	})

	test('sends the old profile addresses to settings', async () => {
		const { router } = await renderRoute({
			path: '/profile/sharing',
			session: {
				user: { id: 'cook', name: 'Cook', email: 'cook@example.com' },
				session: { id: 'cook-session', token: 'token' },
			},
		})

		await expect.poll(() => router.state.location.pathname).toBe('/settings')
		// The old sharing page lands on the public profile section.
		expect(router.state.location.hash).toBe('public-profile')
	})

	describe('moving recipes between kitchens', () => {
		const cook = {
			user: { id: 'cook', name: 'Cook', email: 'cook@example.com' },
			session: { id: 'cook-session', token: 'token' },
		}

		// Moving recipes is rare, so it waits folded under advanced.
		async function openSettings() {
			const rendered = await renderRoute({ path: '/settings', session: cook })

			await rendered.screen.getByText('advanced').click()

			return rendered
		}

		test('imports a recipe file and says what was new and what was already here', async () => {
			transfer.imported.mockResolvedValue({ imported: 2, skipped: 1 })
			const { screen } = await openSettings()
			const text = '{"format":"cocochef/recipes","version":1,"recipes":[]}'

			await userEvent.upload(
				screen.getByLabelText('recipe file'),
				new File([text], 'recipes.json', { type: 'application/json' }),
			)

			await expect
				.element(screen.getByText('2 recipes imported, 1 already here'))
				.toBeVisible()
			expect(transfer.imported).toHaveBeenCalledWith({ data: { text } })
		})

		test('shows why a file was refused', async () => {
			transfer.imported.mockRejectedValue(
				new Error("that isn't a cocochef recipe file"),
			)
			const { screen } = await openSettings()

			await userEvent.upload(
				screen.getByLabelText('recipe file'),
				new File(['nope'], 'notes.json', { type: 'application/json' }),
			)

			await expect
				.element(screen.getByRole('alert'))
				.toHaveTextContent("that isn't a cocochef recipe file")
		})

		test('exports the whole shelf as a file', async () => {
			transfer.exported.mockResolvedValue({
				format: 'cocochef/recipes',
				version: 1,
				exportedAt: new Date().toISOString(),
				recipes: [{ title: 'dal' }],
			})

			const click = vi
				.spyOn(HTMLAnchorElement.prototype, 'click')
				.mockImplementation(() => undefined)

			const { screen } = await openSettings()

			await screen.getByRole('button', { name: 'export all recipes' }).click()
			await expect.element(screen.getByText('exported 1 recipe')).toBeVisible()
			expect(transfer.exported).toHaveBeenCalledWith({ data: {} })
			expect(click).toHaveBeenCalledTimes(1)
		})
	})
})
