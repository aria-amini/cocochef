import { useQuery } from '@tanstack/react-query'

import { dinnerRows } from '@/lib/discover/server'

// The rows of dinners home offers, which its page may have read already; not
// asked for while there is a dinner picked.
export const useDinnerRows = (
	enabled: boolean,
	read?: Awaited<ReturnType<typeof dinnerRows>>,
) =>
	useQuery({
		queryKey: ['dinner-rows'],
		queryFn: () => dinnerRows(),
		initialData: read,
		enabled,
		staleTime: 30_000,
	})
