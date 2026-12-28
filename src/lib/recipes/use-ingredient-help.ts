import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { wantsAmount } from '@/lib/assistant/amounts'
import type { RegroupRequest } from '@/lib/assistant/regroup'
import {
	regroupIngredients,
	suggestAmounts,
	suggestIngredientSections,
	suggestSectionLines,
	suggestSectionName,
} from '@/lib/assistant/server'
import {
	type SuggestionRequest,
	suggestionTitleMin,
} from '@/lib/assistant/suggestions'
import { normalizeIngredientName } from '@/lib/pantry/catalog'
import { useSettled } from '@/lib/utils/use-settled'

import { type IngredientRow, lineOf, regrouped } from './ingredient-rows'

// Each asks once typing settles, and shows nothing without a good answer.
const forGood = { staleTime: Number.POSITIVE_INFINITY }

// The rows grouped by when the steps use them, to offer the cook. Nothing
// when there's no better grouping.
export function useRegroupOffer(
	rows: IngredientRow[],
	steps: string[],
	on: boolean,
) {
	const request: RegroupRequest = {
		ingredients: rows.flatMap((row) => lineOf(row) || []),
		steps,
	}

	const requestKey = JSON.stringify(request)
	const settled = useSettled(request, requestKey)

	const groups = useQuery({
		queryKey: ['ingredient-regroup', settled],
		queryFn: () => regroupIngredients({ data: settled }),
		enabled: on && settled.steps.length > 0 && settled.ingredients.length > 1,
		...forGood,
	}).data?.groups

	// Only an answer about the list as it stands now is offered.
	return on && groups?.length && JSON.stringify(settled) === requestKey
		? regrouped(rows, groups)
		: undefined
}

// Likely amounts for lines written without one, by the line.
export function useAmountGuesses(rows: IngredientRow[], title = '') {
	const ask = {
		title: title.trim(),
		lines: rows.flatMap((row) =>
			!row.heading && wantsAmount(row.text) ? [row.text.trim()] : [],
		),
	}

	const settled = useSettled(ask, JSON.stringify(ask))

	const guessed = useQuery({
		queryKey: ['ingredient-amounts', settled],
		queryFn: () => suggestAmounts({ data: settled }),
		enabled: settled.lines.length > 0,
		...forGood,
	})

	const guesses = new Map(
		settled.lines.flatMap((line, at) => {
			const amount = guessed.data?.amounts[at]

			return amount ? [[line, amount] as const] : []
		}),
	)

	return (row: IngredientRow) =>
		!row.heading && wantsAmount(row.text)
			? guesses.get(row.text.trim())
			: undefined
}

// Lines a section just named here could hold, until the cook adds them all or
// waves them off.
export function useSectionLines({
	title,
	section,
	asked,
	lines,
}: {
	title: string
	section: string
	// Only a section the cook named here suggests anything.
	asked: boolean
	lines: string[]
}) {
	const request = {
		title: title.trim(),
		section: section.trim(),
		ingredients: lines,
	}

	const settled = useSettled(request, JSON.stringify(request))
	const [done, setDone] = useState<string>()

	const suggestions = useQuery({
		queryKey: ['section-lines', settled],
		queryFn: () => suggestSectionLines({ data: settled }),
		enabled: asked && settled.section.length >= 3,
		...forGood,
	})

	return {
		section: settled.section,
		found:
			asked && done !== settled.section ? (suggestions.data?.lines ?? []) : [],
		finish: () => setDone(settled.section),
	}
}

// A name a section with none could take, from what is in it.
export function useSectionName(title: string, lines: string[]) {
	const request = { title: title.trim(), lines }
	const settled = useSettled(request, JSON.stringify(request))

	const guess = useQuery({
		queryKey: ['section-name', settled],
		queryFn: () => suggestSectionName({ data: settled }),
		enabled: settled.lines.length > 1,
		...forGood,
	})

	return settled.lines.length < 2 ? undefined : guess.data?.name || undefined
}

// Sections the recipe's name suggests, taken whole or waved off. What the cook
// already wrote is never suggested again, and what was waved off can be
// brought back.
export function useSectionIdeas(title: string, lines: string[]) {
	const request: SuggestionRequest = {
		title: title.trim(),
		ingredients: lines,
	}

	const settled = useSettled(request, JSON.stringify(request))
	// Hidden at once, before the next answer arrives without them.
	const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())

	const suggestions = useQuery({
		queryKey: ['ingredient-suggestions', settled],
		queryFn: () => suggestIngredientSections({ data: settled }),
		enabled: settled.title.length >= suggestionTitleMin,
		placeholderData: keepPreviousData,
		...forGood,
	})

	const offered =
		request.title.length < suggestionTitleMin
			? []
			: (suggestions.data?.sections ?? []).filter(
					(section) => section.ingredients.length,
				)

	const sections = offered.filter(
		(section) => !dismissed.has(normalizeIngredientName(section.heading)),
	)

	return {
		sections,
		hidden: offered.length - sections.length,
		dismiss: (heading: string) =>
			setDismissed((current) =>
				new Set(current).add(normalizeIngredientName(heading)),
			),
		restore: () => setDismissed(new Set()),
	}
}
