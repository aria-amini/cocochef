// A whole recipe on its way from the search to the page for a new one. Held here
// because a route's params are decoded again as they're read, which would change
// a link in it.
let waiting: string | undefined

export const handOver = (text: string) => {
	waiting = text
}

export const handedOver = () => waiting

export const forget = () => {
	waiting = undefined
}
