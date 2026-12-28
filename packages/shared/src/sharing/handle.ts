// A handle to start from: the account's name, as an address would spell it.
export function handleFrom(name: string) {
	return name
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
}
