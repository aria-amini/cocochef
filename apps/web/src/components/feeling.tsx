import type { PartCount } from '@cocochef/shared/assistant/meal-parts'
import type { Craving } from '@cocochef/shared/discover/ideas'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { PlusIcon } from '@phosphor-icons/react'
import { useState } from 'react'

import { CountryPicker } from '@/components/country-picker'
import { Flag } from '@/components/meal-bubbles'
import { cn } from '@/lib/utils/ui'

export type FeelingKind = 'cuisine' | 'protein' | 'flavor' | 'effort'

export type FeelingPick = { kind: FeelingKind; names: readonly string[] }

// The countries whose food there is most of, each by the look of it, one picked
// at a time; and the rest, and whole areas, behind a dashed one, as with food to
// use up.
export function CountryPicks({
	cravings,
	cuisines,
	picked,
	pickedPhoto,
	onPick,
}: {
	cravings: readonly Craving[]
	cuisines: readonly PartCount[]
	// A country, or an area of them.
	picked: string | undefined
	// One of its dishes.
	pickedPhoto: string | null | undefined
	onPick: (country: string) => void
}) {
	const [choosing, setChoosing] = useState(false)
	const shown = cravings.slice(0, 5)

	// One from the whole list leads, so what's picked is always in sight.
	const countries: {
		part: Pick<PartCount, 'name' | 'flag'>
		photo: string | null | undefined
	}[] =
		picked && !shown.some(({ part }) => part.name === picked)
			? [
					{
						part: cuisines.find(({ name }) => name === picked) ?? {
							name: picked,
						},
						photo: pickedPhoto,
					},
					...shown.slice(0, 4),
				]
			: shown

	return (
		<>
			<ul
				aria-label="countries"
				className="grid grid-cols-4 gap-2 md:grid-cols-6 md:gap-3"
			>
				{countries.map(({ part, photo }, at) => {
					const on = part.name === picked

					return (
						<li
							key={part.name}
							// One line, however wide.
							className={cn('min-w-0', at > 2 && !on && 'hidden md:block')}
						>
							<button
								type="button"
								aria-pressed={on}
								onClick={() => onPick(part.name)}
								className={cn(
									'flex w-full flex-col items-center gap-1.5 rounded-xl border-2 p-1 transition motion-safe:active:scale-95',
									on
										? 'border-kitchen-basil bg-kitchen-basil/20'
										: 'border-transparent',
								)}
							>
								{photo ? (
									<img
										src={sizedPhoto(photo, 400)}
										alt=""
										loading="lazy"
										className="aspect-6/5 w-full rounded-md object-cover"
									/>
								) : (
									<span
										aria-hidden
										className="bg-muted aspect-6/5 w-full rounded-md"
									/>
								)}
								<span className="flex max-w-full items-center gap-1 text-xs font-semibold md:gap-1.5 md:text-sm">
									{part.flag ? <Flag code={part.flag} /> : null}
									<span className="truncate">{part.name}</span>
								</span>
							</button>
						</li>
					)
				})}
				<li className="min-w-0">
					<button
						type="button"
						onClick={() => setChoosing(true)}
						className="flex w-full flex-col items-center gap-1.5 p-1.5 transition motion-safe:active:scale-95"
					>
						<span className="border-foreground/40 grid aspect-6/5 w-full place-items-center rounded-md border border-dashed">
							<PlusIcon size={18} weight="bold" aria-hidden />
						</span>
						<span className="text-xs font-semibold md:text-sm">more</span>
					</button>
				</li>
			</ul>
			<CountryPicker
				cuisines={cuisines}
				picked={picked}
				open={choosing}
				onOpenChange={setChoosing}
				onPick={(name) => {
					setChoosing(false)
					onPick(name)
				}}
			/>
		</>
	)
}
