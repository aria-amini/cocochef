import { useQuery } from '@tanstack/react-query'

import { popularRecipes } from '@/lib/discover/server'

type Popular = Awaited<ReturnType<typeof popularRecipes>>

// The best loved recipes, which a search opens on, and how many there are of each
// kind; a page may have read them already.
export function usePopular(read?: Popular): Partial<Popular> {
	return (
		useQuery({
			queryKey: ['popular-recipes'],
			queryFn: () => popularRecipes(),
			initialData: read,
			staleTime: 30_000,
		}).data ?? {}
	)
}
