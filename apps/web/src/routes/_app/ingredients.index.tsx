import { createFileRoute, redirect } from '@tanstack/react-router'
import * as z from 'zod/mini'

import { ifValid } from '@/lib/utils/search'

// What is on hand is the pantry now; old links still reach it.
export const Route = createFileRoute('/_app/ingredients/')({
	validateSearch: z.object({
		item: ifValid(z.string()),
	}),
	beforeLoad: ({ search }) => {
		throw redirect({ to: '/pantry', search })
	},
})
