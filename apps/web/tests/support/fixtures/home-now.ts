import type { homeNow } from '@/lib/home/server'

// Home with nothing going on, for tests that only pass through it.
export const idleHome: Awaited<ReturnType<typeof homeNow>> = {
	cooking: null,
	shopping: null,
	waiting: 0,
	inProgress: 0,
	loose: 0,
	plans: [],
	groceries: [],
	foods: [],
}
