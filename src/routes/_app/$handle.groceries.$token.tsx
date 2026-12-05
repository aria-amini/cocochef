import { createFileRoute, notFound, redirect } from '@tanstack/react-router'

import {
	SharedGroceries,
	SharedGroceriesGone,
} from '@/components/shared-groceries'
import { readGroceriesAt } from '@/lib/groceries/server'
import { sharedGroceriesInput } from '@/lib/sharing/schema'

// A grocery list shared by link. The token opens it; the handle only reads
// well, so a list whose cook has since changed theirs moves to the new one.
export const Route = createFileRoute('/_app/$handle/groceries/$token')({
	staticData: { header: 'none' },
	loader: async ({ params }) => {
		// A stopped link and a made-up one look the same: not found. Other
		// failures, like the database being down, still reach the error page.
		if (!sharedGroceriesInput.safeParse(params).success) throw notFound()

		const list = await readGroceriesAt({ data: params })

		if (!list) throw notFound()

		if (list.handle !== params.handle)
			throw redirect({
				to: '/$handle/groceries/$token',
				params: { handle: list.handle, token: params.token },
				replace: true,
			})

		return list
	},
	staleTime: 0,
	gcTime: 0,
	headers: () => ({
		'Cache-Control': 'private, no-store',
		'Referrer-Policy': 'no-referrer',
		'X-Robots-Tag': 'noindex, nofollow',
	}),
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData
					? `${loaderData.displayName}'s groceries · cocochef`
					: 'groceries · cocochef',
			},
			{ name: 'robots', content: 'noindex, nofollow' },
			{ name: 'referrer', content: 'no-referrer' },
		],
	}),
	notFoundComponent: SharedGroceriesGone,
	component: () => <SharedGroceries list={Route.useLoaderData()} />,
})
