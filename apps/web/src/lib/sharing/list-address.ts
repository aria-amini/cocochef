import * as z from 'zod/mini'

// A shared grocery list's address. The handle only makes it readable, so any
// generated one passes; the token, 128 random bits, is what opens it. Apart
// from the other schemas, which bring the database's tables, because the page
// checks it too.
export const sharedGroceriesInput = z.object({
	handle: z.string().check(z.maxLength(80)),
	token: z.string().check(z.regex(/^[\w-]{22}$/)),
})
