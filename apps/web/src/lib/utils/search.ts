import { catch as or, optional } from 'zod/mini'
import type { ZodMiniType } from 'zod/mini'

// Part of an address's search that is left out when it is missing or wrong,
// rather than failing the page. Routes check their search with zod/mini, not
// zod: every route's file is in the app's first download.
export const ifValid = <Schema extends ZodMiniType>(schema: Schema) =>
	or(optional(schema), undefined)
