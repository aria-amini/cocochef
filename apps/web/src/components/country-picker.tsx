import type { PartCount } from '@cocochef/shared/assistant/meal-parts'

import { Flag } from '@/components/meal-bubbles'
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'

// Every country with a recipe, by region, each a tap from its food.
export function CountryPicker({
	cuisines,
	open,
	onOpenChange,
	onPick,
}: {
	cuisines: readonly PartCount[]
	open: boolean
	onOpenChange: (open: boolean) => void
	onPick: (country: PartCount) => void
}) {
	const regions = cuisines
		.filter(({ region }) => !region)
		.map(({ name }) => ({
			name,
			countries: cuisines
				.filter(({ region, count }) => region === name && count > 0)
				.sort((a, b) => b.count - a.count),
		}))
		.filter(({ countries }) => countries.length)

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>pick a country</DialogTitle>
				</DialogHeader>
				<div className="flex flex-col gap-5">
					{regions.map(({ name, countries }) => (
						<section key={name} aria-label={name}>
							<h3 className="text-muted-foreground mb-1 text-sm font-semibold">
								{name}
							</h3>
							<ul className="-mx-2 grid grid-cols-2 sm:grid-cols-3">
								{countries.map((country) => (
									<li key={country.name} className="min-w-0">
										<button
											type="button"
											onClick={() => onPick(country)}
											className="hover:bg-muted flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-base font-semibold transition-colors"
										>
											{country.flag ? <Flag code={country.flag} /> : null}
											<span className="truncate">{country.name}</span>
										</button>
									</li>
								))}
							</ul>
						</section>
					))}
				</div>
			</DialogContent>
		</Dialog>
	)
}
