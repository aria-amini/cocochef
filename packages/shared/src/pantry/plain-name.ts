// A food's name in the plain words it is matched by: lowercase, with no
// accents or punctuation, and each word in the singular.
export function singularIngredientWords(name: string) {
	return name
		.split(' ')
		.map((word) => {
			if (word.endsWith('ies')) return `${word.slice(0, -3)}y`

			if (word.endsWith('oes')) return word.slice(0, -2)

			if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)

			return word
		})
		.join(' ')
}

export function normalizeName(name: string) {
	return name
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
}
