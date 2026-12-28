import { useQuery, useQueryClient } from '@tanstack/react-query'

import { productPhoto } from '@/lib/pantry/photo'
import { listBrands } from '@/lib/pantry/server'

import { commonBrands } from './brands'
import { findInPantry } from './foods'

const brandsKey = ['brands'] as const

// The brands offered for a food: the ones the cook has named for it first,
// then the common ones. One used is offered from then on, without waiting
// for the save.
export function useBrands(food: string) {
	const client = useQueryClient()

	const used = useQuery({
		queryKey: brandsKey,
		queryFn: () => listBrands(),
		staleTime: 60_000,
	}).data

	return {
		offered: [
			...new Set([
				...(used ?? [])
					.filter((each) => findInPantry(each.text, [{ name: food }]))
					.map((each) => each.brand),
				...commonBrands(food),
			]),
		],
		use: (brand: string) =>
			client.setQueryData<{ text: string; brand: string }[]>(
				brandsKey,
				(now = []) => [{ text: food, brand }, ...now],
			),
	}
}

// A photo of the package, when the cook named a brand and one is found.
export const useProductPhoto = (food: string, brand: string | null) =>
	useQuery({
		queryKey: ['product-photo', food.toLowerCase(), brand?.toLowerCase()],
		queryFn: () => productPhoto({ data: { food, brand: brand ?? '' } }),
		enabled: !!brand,
		staleTime: Infinity,
	}).data
