import { createFileRoute, notFound } from '@tanstack/react-router'

import { PageTitle } from '@/components/page'
import {
	SettingsGroup,
	settingsRowClassName,
} from '@/components/settings-group'
import { getAdminCounts } from '@/lib/admin/server'

export const Route = createFileRoute('/_app/admin')({
	loader: async () => {
		const counts = await getAdminCounts()

		if (!counts) throw notFound()

		return counts
	},
	headers: () => ({ 'Cache-Control': 'private, no-store' }),
	head: () => ({ meta: [{ title: 'admin · cocochef' }] }),
	component: Admin,
})

function Admin() {
	const { people, recipes, cooking, kitchens } = Route.useLoaderData()

	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6 md:p-10">
			<PageTitle>admin</PageTitle>
			<SettingsGroup title="people">
				<Count label="accounts" value={people.total} />
				<Count label="new this week" value={people.newThisWeek} />
				<Count label="visited this week" value={people.visitedThisWeek} />
			</SettingsGroup>
			<SettingsGroup title="recipes">
				<Count label="from the web" value={recipes.catalogue} />
				<Count label="written by cooks" value={recipes.written} />
				<Count label="saved to a shelf" value={recipes.saved} />
				<Count label="public" value={recipes.shared} />
			</SettingsGroup>
			<SettingsGroup title="cooking">
				<Count label="meals cooked" value={cooking.cooked} />
				<Count label="cooked this week" value={cooking.cookedThisWeek} />
				<Count
					label="people who cooked this week"
					value={cooking.cookingThisWeek}
				/>
			</SettingsGroup>
			<SettingsGroup
				title="kitchens"
				hint="totals only. whose they are, and what's in them, is never shown."
			>
				<Count label="foods in pantries" value={kitchens.pantry} />
				<Count label="lines on grocery lists" value={kitchens.groceries} />
				<Count label="agents connected" value={kitchens.agents} />
			</SettingsGroup>
		</main>
	)
}

function Count({ label, value }: { label: string; value: number }) {
	return (
		<div className={settingsRowClassName}>
			<span className="flex-1">{label}</span>
			<span className="font-bold tabular-nums">
				{value.toLocaleString('en-US')}
			</span>
		</div>
	)
}
