import type { PartCount } from '@cocochef/shared/assistant/meal-parts'
import type { Craving } from '@cocochef/shared/discover/ideas'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import { useState } from 'react'

import { CountryPicker } from '@/components/country-picker'
import { Flag } from '@/components/meal-bubbles'
import { MoreButton, PageSection } from '@/components/page-section'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils/ui'

export type FeelingKind = 'cuisine' | 'protein' | 'flavor' | 'effort'

export type FeelingPick = { kind: FeelingKind; part: PartCount }

// For a cook with an appetite and no dish in mind: a country's food by the
// look of it, each every recipe from there. The rest are the search's filters.
export function Cravings({
	cravings,
	cuisines,
	onPick,
}: {
	// Not there yet while they are read.
	cravings: Craving[] | undefined
	cuisines: readonly PartCount[]
	onPick: (pick: FeelingPick) => void
}) {
	const [choosing, setChoosing] = useState(false)

	if (cravings?.length === 0) return null

	const pick = (part: PartCount) => onPick({ kind: 'cuisine', part })

	return (
		<PageSection
			title="what sounds good?"
			end={<MoreButton onClick={() => setChoosing(true)}>all</MoreButton>}
		>
			<ul className="grid grid-cols-4 gap-2 md:grid-cols-6 md:gap-3">
				{cravings
					? null
					: [0, 1, 2, 3].map((each) => (
							<li key={each} aria-hidden>
								<Skeleton className="aspect-6/5 w-full" />
								<Skeleton kind="line" className="mx-auto mt-2.5 h-4 w-14" />
							</li>
						))}
				{cravings?.slice(0, 6).map(({ part, photo }, at) => (
					<li
						key={part.name}
						// One line, however wide: four on a phone, six beside the list.
						className={cn('min-w-0', at > 3 && 'hidden md:block')}
					>
						<button
							type="button"
							onClick={() => pick(part)}
							className="flex w-full flex-col items-center gap-1.5 transition motion-safe:active:scale-95"
						>
							<img
								src={sizedPhoto(photo, 400)}
								alt=""
								loading="lazy"
								className="aspect-6/5 w-full rounded-xl object-cover"
							/>
							<span className="flex max-w-full items-center gap-1 text-xs font-semibold md:gap-1.5 md:text-sm">
								{part.flag ? <Flag code={part.flag} /> : null}
								<span className="truncate">{part.name}</span>
							</span>
						</button>
					</li>
				))}
			</ul>
			<CountryPicker
				cuisines={cuisines}
				open={choosing}
				onOpenChange={setChoosing}
				onPick={(country) => {
					setChoosing(false)
					pick(country)
				}}
			/>
		</PageSection>
	)
}
