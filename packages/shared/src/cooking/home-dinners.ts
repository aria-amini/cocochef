import type { homeNow } from '@/lib/home/server'

import type { Planned } from './use-in-progress-row'

// What home leads with: the recipe on the stove, else the last one planned. One
// dinner gets the big card. More are all alike, as none is the main one.
export function homeDinners(
	cooking: Awaited<ReturnType<typeof homeNow>>['cooking'],
	plans: readonly Planned[],
) {
	const lead = cooking ? undefined : plans[0]
	const leadId = cooking?.recipeId ?? lead?.recipeId

	const several =
		plans.length > 1 && plans.some((plan) => plan.recipeId === leadId)

	return {
		any: !!leadId,
		lead: several ? undefined : lead,
		cooking: several ? undefined : cooking,
		// The cooking one's plan, when it was planned.
		cookingPlan: plans.find((plan) => plan.recipeId === cooking?.recipeId),
		rest: several ? plans : plans.filter((plan) => plan.recipeId !== leadId),
		// What's under way already, so never offered as something to make.
		started: [
			...(leadId ? [leadId] : []),
			...plans.map((plan) => plan.recipeId),
		],
	}
}
