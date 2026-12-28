import {
	type MealTags,
	proteinGroupOf,
} from '@cocochef/shared/assistant/meal-parts'
import { recipeTags } from '@cocochef/shared/recipes/tags'
import {
	SnowflakeIcon,
	ThermometerColdIcon,
	ThermometerHotIcon,
} from '@phosphor-icons/react'

import { CourseIcon, DietIcon, ProteinIcon } from '@/components/course-icon'
import { Flag } from '@/components/meal-bubbles'
import { cn } from '@/lib/utils/ui'

const tagClassName =
	'bg-muted inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 md:gap-1.5 md:px-2.5'

const temperatureMarks = new Map([
	[
		'frozen',
		<SnowflakeIcon key="frozen" size={12} weight="bold" aria-hidden />,
	],
	[
		'cool',
		<ThermometerColdIcon key="cool" size={12} weight="bold" aria-hidden />,
	],
	[
		'warm',
		<ThermometerHotIcon key="warm" size={12} weight="bold" aria-hidden />,
	],
])

function TagMark({ tag }: { tag: ReturnType<typeof recipeTags>[number] }) {
	switch (tag.kind) {
		case 'place':
			return tag.flag ? <Flag code={tag.flag} /> : null
		case 'course':
			return <CourseIcon course={tag.name} size={12} />
		case 'temperature':
			return temperatureMarks.get(tag.name)
		case 'protein':
			return (
				<ProteinIcon
					protein={tag.name}
					group={proteinGroupOf(tag.name)}
					size={12}
				/>
			)
		case 'diet':
			return (
				<DietIcon
					diet={tag.name === 'vegan' ? 'vegan' : 'vegetarian'}
					size={12}
				/>
			)
	}
}

// A recipe's kind at a glance, as small tags, the same in a list and on its
// page.
export function RecipeTags({
	title,
	tags,
	vegetarian,
	vegan = false,
	withTemperature = false,
	oneLine = false,
	className,
}: {
	title: string
	tags: MealTags | null | undefined
	vegetarian: boolean
	vegan?: boolean | undefined
	withTemperature?: boolean
	// On a phone's row, the two tags that say the most, on one line.
	oneLine?: boolean
	className?: string | undefined
}) {
	const shown = recipeTags({
		title,
		tags,
		vegetarian,
		vegan,
		withTemperature,
	})

	return (
		<span
			className={cn(
				'flex gap-1 text-xs font-semibold lowercase md:gap-1.5 md:text-sm',
				oneLine ? 'overflow-hidden md:flex-wrap' : 'flex-wrap',
				className,
			)}
		>
			{shown.map((tag) => (
				<span
					key={`${tag.kind}:${tag.name}`}
					className={cn(
						tagClassName,
						oneLine && !tag.telling && 'hidden md:inline-flex',
					)}
				>
					<TagMark tag={tag} />
					{tag.name}
				</span>
			))}
		</span>
	)
}
