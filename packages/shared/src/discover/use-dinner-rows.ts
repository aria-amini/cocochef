import {
	keepPreviousData,
	useInfiniteQuery,
	useQuery,
} from '@tanstack/react-query'

import { dinnerRows, dinnersUsing, moreDinners } from '@/lib/discover/server'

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

// More dinners of a kind than its row holds, a lot at a time. Nothing is read
// until the first lot is asked for, but a country's, which has no row.
export const useMoreDinners = (
	why: 'popular' | 'quick' | 'country',
	country?: string,
) =>
	useInfiniteQuery({
		queryKey: ['dinner-rows', 'more', why, country],
		queryFn: ({ pageParam }) =>
			moreDinners({ data: { why, country, from: pageParam } }),
		initialPageParam: 0,
		getNextPageParam: (last) => last.next,
		enabled: country !== undefined,
		staleTime: 300_000,
	})
