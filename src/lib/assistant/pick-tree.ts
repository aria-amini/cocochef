import type { PartCount } from './meal-parts'

// Choices in two levels, such as regions and their countries: a region is
// ticked whole or opened to its countries. Taking one country off a whole
// region keeps the rest; ticking every country listed makes it whole again.
export function pickTree({
	options,
	value,
	query,
}: {
	options: readonly PartCount[]
	value: readonly string[]
	query: string
}) {
	const words = query.trim().toLowerCase()
	const matches = (name: string) => name.toLowerCase().includes(words)

	const childrenOf = (top: string) =>
		options.filter(({ region }) => region === top)

	// What's picked outside a top choice, and which of its own are.
	const split = (top: string) => {
		const names = childrenOf(top).map(({ name }) => name)

		return {
			names,
			others: value.filter((name) => name !== top && !names.includes(name)),
			mine: names.filter((name) => value.includes(name)),
		}
	}

	// What's picked once a child is ticked or unticked, its top choice kept
	// whole or not as it should be.
	function toggleChild(child: PartCount) {
		const top = child.region ?? ''
		const { names, others, mine } = split(top)
		const now = value.includes(top) ? names : mine

		const next = now.includes(child.name)
			? now.filter((name) => name !== child.name)
			: [...now, child.name]

		return next.length === names.length
			? [...others, top]
			: [...others, ...next]
	}

	return {
		// The most found, for a quick pick.
		popular: words
			? []
			: options
					.filter((option) => option.region && option.count > 0)
					.sort((a, b) => b.count - a.count)
					.slice(0, 6),
		tops: options
			.filter(
				(option) =>
					!option.region &&
					(!words ||
						matches(option.name) ||
						childrenOf(option.name).some(({ name }) => matches(name))),
			)
			.map((option) => {
				const { others, mine } = split(option.name)
				const whole = value.includes(option.name)
				const some = !whole && mine.length > 0

				const children = childrenOf(option.name).filter(
					({ name }) => !words || matches(option.name) || matches(name),
				)

				return {
					option,
					children,
					whole,
					some,
					// Searching opens every top choice with a match inside.
					found: !!words && children.length > 0 && !matches(option.name),
					// What's picked once it is ticked or unticked.
					toggled: whole || some ? others : [...others, option.name],
				}
			}),
		toggleChild,
		isPicked: (child: PartCount) =>
			value.includes(child.name) ||
			(child.region !== undefined && value.includes(child.region)),
	}
}
