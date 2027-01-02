import { showAdded } from '@cocochef/shared/groceries/added'
import { ShoppingCartSimpleIcon } from '@phosphor-icons/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, test } from 'vite-plus/test'
import { render } from 'vitest-browser-react'

import { GroceryTabIcon } from './grocery-badge'

test('shows one cart, however many times foods were added', async () => {
	const { container } = await render(
		<QueryClientProvider client={new QueryClient()}>
			<GroceryTabIcon icon={ShoppingCartSimpleIcon} size={24} weight="fill" />
		</QueryClientProvider>,
	)

	for (const count of [1, 2, 3]) {
		showAdded(count)
		await expect.element(container).toHaveTextContent(`+${count}`)
	}

	await expect.element(container, { timeout: 4000 }).not.toHaveTextContent('+')
	expect(container.querySelectorAll('svg')).toHaveLength(1)
})
