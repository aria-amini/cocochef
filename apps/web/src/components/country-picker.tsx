import type { PartCount } from '@cocochef/shared/assistant/meal-parts'
import { cuisineAreas } from '@cocochef/shared/discover/areas'
import { PlusIcon } from '@phosphor-icons/react'
import { useState } from 'react'

import { Flag } from '@/components/meal-bubbles'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'

// The world by area, each to pick whole or by a country: those with the most
// recipes, and the rest behind "more".
export function CountryPicker({
	cuisines,
	picked,
	open,
	onOpenChange,
	onPick,
}: {
	cuisines: readonly PartCount[]
	picked: string | undefined
	open: boolean
	onOpenChange: (open: boolean) => void
	// An area's name, or a country's.
	onPick: (cuisine: string) => void
}) {
	// The areas showing every country.
	const [whole, setWhole] = useState<readonly string[]>([])

	const chip = (name: string, words: React.ReactNode, label?: string) => (
		<Button
			key={name}
			size="sm"
			docked
			variant={name === picked ? 'default' : 'secondary'}
			aria-pressed={name === picked}
			aria-label={label}
			onClick={() => onPick(name)}
		>
			{words}
		</Button>
	)

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>pick a country</DialogTitle>
				</DialogHeader>
				<div className="flex flex-col gap-4">
					{cuisineAreas(cuisines).map(({ name, countries, more }) => (
						<section key={name} aria-label={name}>
							<h3 className="mb-1.5 font-semibold">{name}</h3>
							<div className="flex flex-wrap gap-2">
								{chip(name, 'all', `all ${name}`)}
								{[...countries, ...(whole.includes(name) ? more : [])].map(
									(country) =>
										chip(
											country.name,
											<>
												{country.flag ? <Flag code={country.flag} /> : null}
												{country.name}
											</>,
										),
								)}
								{more.length && !whole.includes(name) ? (
									<Button
										size="sm"
										docked
										variant="ghosted"
										aria-label={`more ${name}`}
										onClick={() => setWhole([...whole, name])}
									>
										<PlusIcon weight="bold" aria-hidden />
										{more.length} more
									</Button>
								) : null}
							</div>
						</section>
					))}
				</div>
			</DialogContent>
		</Dialog>
	)
}
