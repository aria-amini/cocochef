import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { dinnerRows, dinnersUsing } from '@/lib/discover/server'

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

// The dinners that use up the foods picked. The last ones stay while a food is
// added or taken off.
export const useDinnersUsing = (foods: readonly string[], enabled: boolean) =>
	useQuery({
		queryKey: ['dinner-rows', 'using', ...foods],
		queryFn: () => dinnersUsing({ data: { foods: [...foods] } }),
		enabled: enabled && foods.length > 0,
		placeholderData: keepPreviousData,
		staleTime: 30_000,
	})
