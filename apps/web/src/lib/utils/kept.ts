// Keeps what `read` found. Once that is `forMs` old, whoever asks next still
// gets it at once and it is read again behind them: only the very first waits.
export function kept<Args extends unknown[], Found>(
	forMs: number,
	read: (...args: Args) => Promise<Found>,
) {
	let last: { at: number; found: Found } | undefined
	let reading: Promise<Found> | undefined

	return async (...args: Args) => {
		if (last && Date.now() - last.at < forMs) return last.found

		reading ??= read(...args)
			.then((found) => {
				last = { at: Date.now(), found }

				return found
			})
			.finally(() => {
				reading = undefined
			})

		if (!last) return reading

		// What was found before stands until a read works.
		reading.catch((error) =>
			console.error('kept what was read before:', String(error)),
		)

		return last.found
	}
}
