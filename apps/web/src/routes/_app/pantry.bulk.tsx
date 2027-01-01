import { catalogSectionIds } from '@cocochef/shared/pantry/catalog'
import { shelfOfAisle } from '@cocochef/shared/pantry/kinds'
import { createFileRoute, redirect } from '@tanstack/react-router'
import * as z from 'zod/mini'

import { ifValid } from '@/lib/utils/search'

// Adding food lives on the shelves now, beside what's kept; old links to
// an aisle open its shelf.
export const Route = createFileRoute('/_app/pantry/bulk')({
	validateSearch: z.object({
		cat: ifValid(z.enum(catalogSectionIds)),
	}),
	beforeLoad: ({ search }) => {
		throw redirect({
			to: '/pantry/staples',
			search: search.cat ? { shelf: shelfOfAisle(search.cat) } : {},
			replace: true,
		})
	},
})
