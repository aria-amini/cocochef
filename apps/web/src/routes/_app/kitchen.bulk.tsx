import { catalogSectionId } from '@cocochef/shared/pantry/catalog'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

// Stocking up lives under the pantry now; old links still reach it.
export const Route = createFileRoute('/_app/kitchen/bulk')({
	validateSearch: z.object({
		cat: catalogSectionId.optional().catch(undefined),
	}),
	beforeLoad: ({ search }) => {
		throw redirect({ to: '/pantry/bulk', search, replace: true })
	},
})
