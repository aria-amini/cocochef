import { parseIngredientLine, settledAmount } from './ingredient-line'

// A whole ingredient line ("2 cloves garlic") is completed by its name alone.
export type LineCompletion = {
	// The part of the value suggestions match against.
	query: (value: string) => string
	// The value with that part swapped for the picked suggestion.
	apply: (value: string, suggestion: string) => string
}

// Suggestions finish the food's name in a whole ingredient line, with or
// without an amount: "salm" and "2 lb salm" both offer salmon. A line that
// starts with a number waits for a space to finish its amount, so "1" on its
// way to "12 g" offers nothing yet.
export const lineCompletion: LineCompletion = {
	query: (line) =>
		settledAmount(line) || !/^\s*\p{N}/u.test(line)
			? parseIngredientLine(line).name
			: '',
	// The name is the line's last words, however they were spaced; the amount
	// stays as typed.
	apply: (line, suggestion) => {
		const words = parseIngredientLine(line).name.split(/\s+/).filter(Boolean)
		const name = new RegExp(`(?:\\S+\\s*){${words.length}}$`)

		return line.replace(name, '') + suggestion
	},
}
