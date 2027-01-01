import { catalogSectionIds } from '@cocochef/shared/pantry/catalog'
import { createFileRoute, redirect } from '@tanstack/react-router'
import * as z from 'zod/mini'

import { ifValid } from '@/lib/utils/search'

// Stocking up lives under the pantry now; old links still reach it.
export const Route = createFileRoute('/_app/kitchen/bulk')({
	validateSearch: z.object({
		cat: ifValid(z.enum(catalogSectionIds)),
	}),
	beforeLoad: ({ search }) => {
		throw redirect({ to: '/pantry/bulk', search, replace: true })
	},
})
