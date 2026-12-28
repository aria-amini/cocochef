// The session's token, held here for code outside React, which calls the
// server with it. SessionProvider keeps it.
let token: string | null = null

let onExpire: (() => void) | undefined

export const readToken = () => token

export function holdToken(next: string | null, expired: () => void) {
	token = next
	onExpire = expired
}

// The server no longer knows this token.
export const expireToken = () => onExpire?.()
