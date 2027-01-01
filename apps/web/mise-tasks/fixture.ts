// Fills a development or preview database that has no shared recipes. A
// development one gets the catalogue snapshot (src/db/snapshot.ts) when this
// machine has it; otherwise, and in previews, it gets the recipe fixture
// (src/db/fixtures). A development one then gets Aria's own account
// (src/db/account.ts), on the machine that has it. `vp run db:migrate` and the
// Railway pre-deploy run this after migrations. It never touches production.
import { existsSync } from 'node:fs'

import { Pool } from 'pg'

import { loadRecipeFixture } from '../src/db/fixtures/load.ts'
import {
	accountFile,
	loadRecipeSnapshot,
	snapshotFile,
} from '../src/db/snapshot.ts'

const environment = process.env.APP_ENV

async function loadSnapshot(pool: Pool) {
	if (environment !== 'development' || !existsSync(snapshotFile)) return

	try {
		const { added, skipped } = await loadRecipeSnapshot(pool)

		console.log(`Recipe snapshot: added ${added} shared recipes.`)

		if (skipped.length)
			console.log(`Not in this branch's schema: ${skipped.join(', ')}`)
	} catch (error) {
		console.warn('Recipe snapshot failed, so using the fixture:', error)
	}
}

async function loadOwnAccount(pool: Pool) {
	if (environment !== 'development' || !existsSync(accountFile)) return

	try {
		// Imported here because a deploy runs this file without the S3 client.
		const { loadAccount } = await import('../src/db/account.ts')

		console.log(await loadAccount(pool))
	} catch (error) {
		console.warn(
			'Your account failed to load. `vp run account:load` tries again:',
			error instanceof Error ? error.message : error,
		)
	}
}

if (environment !== 'development' && environment !== 'preview') {
	console.log(`Recipe fixture skipped (APP_ENV=${environment ?? 'unset'}).`)
} else {
	const pool = new Pool({ connectionString: process.env.DATABASE_URL })

	try {
		const { rowCount } = await pool.query(
			'select 1 from recipes where user_id is null limit 1',
		)

		if (!rowCount) await loadSnapshot(pool)

		const added = await loadRecipeFixture(pool)

		console.log(
			added
				? `Recipe fixture: added ${added} shared recipes.`
				: 'Recipe fixture skipped: the database already has shared recipes.',
		)

		// An older database is refreshed by hand, with `vp run account:load`.
		if (!rowCount) await loadOwnAccount(pool)
	} finally {
		await pool.end()
	}
}
