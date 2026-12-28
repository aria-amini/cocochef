import { asRecipeUrl } from '@/lib/discover/use-online-recipes'

// A link as a cook types it, with or without its https://.
export function linkFrom(value: string) {
	const trimmed = value.trim()

	return (
		asRecipeUrl(trimmed) ??
		(/^[\w-]+(\.[\w-]+)+\/\S*$/.test(trimmed)
			? `https://${trimmed}`
			: undefined)
	)
}
