import type { FinderFilters } from '@cocochef/shared/discover/use-finder'
import { useLocalSearchParams } from 'expo-router'

import { Finder } from '~/components/finder'

// The search over the app, blank or already asked: by words, filters or both.
// A recipe picked opens over it, so the way back finds it as it was left.
export default function SearchScreen() {
	const { words = '', filters } = useLocalSearchParams<{
		words?: string
		filters?: string
	}>()

	return (
		<Finder
			initial={words}
			{...(filters
				? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- openSearch wrote it.
					{ initialFilters: JSON.parse(filters) as FinderFilters }
				: {})}
			focus={!words && !filters}
		/>
	)
}
