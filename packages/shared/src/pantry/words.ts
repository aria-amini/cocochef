import { count } from '../utils/count'
import { keepsAWhile } from './kinds'
import type { PantryLevel } from './model'

// Food going off within the week is worth using first; the week after is
// worth knowing about.
const weekDays = 7

const horizonDays = 14

// Two states, not three: a food is had, or wanted. Low and out, kept apart
// in the pantry's records, both mean get more, and a recipe still counts
// low food as home.
export const getsMore = (item: { level: PantryLevel }) =>
	item.level !== 'plenty'

// How long food has left, in a cook's words, short enough for a pill.
export function daysWord(days: number) {
	return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `${days} days`
}

// How long ago food came in, in days.
export function boughtAgo(days: number) {
	return days === 0
		? 'bought today'
		: days === 1
			? 'bought yesterday'
			: `bought ${days} days ago`
}

// How long food has left, as a cook would say it.
function keepsFor(days: number) {
	if (days <= 0) return 'use today'

	if (days < 14) return `${count(days, 'day', 'days')} left`

	if (days <= 60) return `~${Math.round(days / 7)} wks`

	if (days <= 365) return `~${Math.max(1, Math.round(days / 30))} mo`

	return 'keeps'
}

// How much is left, in words: a count when the cook keeps one, else whether
// to get more.
export function leftOf(item: { level: PantryLevel; quantity: number | null }) {
	if (getsMore(item)) return 'get more'

	return item.quantity === null ? 'enough' : `${item.quantity} left`
}

const dateFormat = new Intl.DateTimeFormat('en', {
	month: 'short',
	day: 'numeric',
})

// When a food came in, went in the freezer, and how long it has.
export function datesOf(item: {
	level: PantryLevel
	boughtAt: Date
	boughtDaysAgo: number
	frozenAt: Date | null
	daysLeft: number
}) {
	const dates = [
		{
			label: 'bought',
			value:
				item.boughtDaysAgo < 7
					? boughtAgo(item.boughtDaysAgo).replace(/^bought /, '')
					: dateFormat.format(item.boughtAt).toLowerCase(),
		},
	]

	if (item.frozenAt)
		dates.push({
			label: 'frozen',
			value: dateFormat.format(item.frozenAt).toLowerCase(),
		})

	if (item.level !== 'out' && item.daysLeft <= 365)
		dates.push({ label: 'keeps', value: keepsFor(item.daysLeft) })

	return dates
}

// Out first, then low, each by name.
export const byShortness = <Item extends { name: string; level: PantryLevel }>(
	items: Item[],
) =>
	items
		.filter(getsMore)
		.sort(
			(a, b) =>
				Number(b.level === 'out') - Number(a.level === 'out') ||
				a.name.localeCompare(b.name),
		)

// Fresh food by how long it has, soonest first. Food to get more of sits in
// one place, and what keeps a while, had or not, on its shelf: both off the
// timeline.
export function timelineOf<
	Item extends { name: string; level: PantryLevel; daysLeft: number },
>(items: Item[]) {
	const left = items
		.filter((item) => !keepsAWhile(item) && !getsMore(item))
		.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name))

	const between = (after: number, until: number) =>
		left.filter((item) => item.daysLeft > after && item.daysLeft <= until)

	return [
		{ label: 'use now', items: between(-Infinity, 1) },
		{ label: 'this week', items: between(1, weekDays) },
		{ label: 'next week', items: between(weekDays, horizonDays) },
	].filter((stretch) => stretch.items.length)
}

// What's worth saying of a food on its picture: low, out, or how long it has when
// that isn't long; in full, and short enough for the corner.
export function tileNote(
	item: Parameters<typeof keepsAWhile>[0] & Parameters<typeof getsMore>[0],
) {
	const out = item.level === 'out'
	const more = getsMore(item)
	const days = keepsAWhile(item) ? undefined : daysWord(item.daysLeft)
	const note = more ? (out ? 'out' : 'low') : days

	return {
		out,
		note,
		short: note && (more || item.daysLeft <= 0 ? note : `${item.daysLeft}d`),
		// Today, tomorrow and out; then low and the next few days.
		tone:
			out || (!more && item.daysLeft <= 1)
				? ('now' as const)
				: more || item.daysLeft <= 3
					? ('soon' as const)
					: ('later' as const),
	}
}
