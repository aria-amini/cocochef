// Reads the ratings of shared recipes again, those read longest ago first: each
// one's page is fetched as the importer fetches it, one at a time with a pause
// between, and its stars, rating count, comment count and first day are stored,
// with the count kept by day. Run weekly, the counts show what is catching on.
// A page that refuses a plain fetch, or gives no rating, is left as it is.
//
//   vp run recipes:ratings              # up to 200 recipes
//   vp run recipes:ratings -- 50

import { setTimeout as pause } from 'node:timers/promises'

import { parseRecipe } from '../src/lib/import/parse'
import { fetchPlain } from '../src/lib/import/public-fetch'
import { ratingsToRead, saveRatings } from '../src/lib/recipes/repository'

// `vp run` passes its own `--` along.
const [count] = process.argv.slice(2).filter((arg) => arg !== '--')

const limit = Number(count ?? 200)

if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000)
	throw new Error('Limit must be between 1 and 5000.')

const due = await ratingsToRead(limit)

let rated = 0

for (const [at, recipe] of due.entries()) {
	if (!recipe.sourceUrl) continue

	try {
		// The importer's own fetch: every hop must be a public address.
		const page = await fetchPlain(recipe.sourceUrl)

		if (!page) console.log('  refused, or not a recipe page')

		const found = page ? parseRecipe(page.html, page.url) : undefined

		await saveRatings(recipe.id, found ?? undefined)

		if (found?.rating) rated++

		console.log(
			`${at + 1}/${due.length} ${found?.rating ? `★ ${found.rating.value} (${found.rating.count})` : 'no rating'} ${found?.publishedAt?.toISOString().slice(0, 10) ?? 'no date'}  ${recipe.sourceUrl}`,
		)
	} catch (error) {
		console.log(
			`${at + 1}/${due.length} skipped (${error instanceof Error ? error.message : String(error)})  ${recipe.sourceUrl}`,
		)
		await saveRatings(recipe.id, undefined)
	}

	// One page a second, so no site sees a burst.
	await pause(1000)
}

console.log(`\n${rated} of ${due.length} recipes rated`)

process.exit(0)
