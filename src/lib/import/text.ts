// Text taken out of markup, as one clean line.
export function tidyText(text: string) {
	return (
		text
			.replaceAll(/\s+/g, ' ')
			// Tags stripped from inside brackets and before punctuation leave spaces
			// behind, and some sites wrap amounts in two sets of brackets.
			.replaceAll(/\(\s+/g, '(')
			.replaceAll(/\s+([),.;:!?])/g, '$1')
			.replaceAll(/\(\(([^()]*)\)\)/g, '($1)')
			.trim()
	)
}
