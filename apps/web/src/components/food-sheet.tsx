import { useKitchen } from '@cocochef/shared/pantry/use-kitchen'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'

import { ItemSheet } from '@/components/item-sheet'
import { DetailPanel } from '@/components/kitchen-page'
import { listPantry } from '@/lib/pantry/server'

// A food of the kitchen's up close from home, as its row in the pantry opens it.
export function FoodSheet({
	id,
	from,
	waiting,
	onClose,
}: {
	id: string
	// What was tapped, for it to open beside.
	from: Element
	// What is still to buy.
	waiting: Parameters<typeof useKitchen>[0]['waiting']
	onClose: () => void
}) {
	const router = useRouter()
	const client = useQueryClient()

	const pantry = useQuery({
		queryKey: ['pantry', 'items'],
		queryFn: () => listPantry(),
		staleTime: 0,
	})

	const kitchen = useKitchen({
		saved: pantry.data ?? [],
		waiting,
		refresh: async () => {
			await Promise.all([
				client.invalidateQueries({ queryKey: ['pantry'] }),
				router.invalidate({ sync: true }),
			])
		},
	})

	const item = kitchen.items.find((each) => each.id === id)

	if (!item) return null

	return (
		<ItemSheet
			anchor={() => (from.isConnected ? from : null)}
			title={item.name}
			// Focus starts on done, not on a level a stray key would change.
			initialFocus={() =>
				document.querySelector<HTMLElement>('[data-sheet-done]')
			}
			onClose={onClose}
		>
			<DetailPanel
				item={item}
				kitchen={kitchen}
				onRemove={() => {
					onClose()
					kitchen.remove(item)
				}}
			/>
		</ItemSheet>
	)
}
