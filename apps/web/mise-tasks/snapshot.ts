// Saves this worktree's shared recipes as the snapshot new worktrees start
// from, or adds the snapshot's to a database that already has some.
//
//   vp run recipes:snapshot save
//   vp run recipes:snapshot load
import { Pool } from 'pg'

import {
	loadRecipeSnapshot,
	saveRecipeSnapshot,
	snapshotFile,
} from '../src/db/snapshot.ts'

// `vp run` passes its own `--` along.
const [action] = process.argv.slice(2).filter((arg) => arg !== '--')

if (process.env.APP_ENV !== 'development')
	throw new Error('The recipe snapshot is only for development databases.')

const pool = new Pool({ connectionString: process.env.DATABASE_URL })

try {
	if (action === 'save') {
		const saved = await saveRecipeSnapshot(pool)

		console.log(`Saved ${saved} shared recipes to ${snapshotFile}.`)
	} else if (action === 'load') {
		const { added, skipped } = await loadRecipeSnapshot(pool)

		console.log(`Added ${added} shared recipes.`)

		if (skipped.length)
			console.log(`Not in this branch's schema: ${skipped.join(', ')}`)
	} else {
		throw new Error('Say `save` or `load`.')
	}
} finally {
	await pool.end()
}
