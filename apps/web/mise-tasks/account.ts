// Puts Aria's own account in this worktree's database and its photos in this
// worktree's bucket, or refreshes them (src/db/account.ts):
//
//   vp run account:load
import { Pool } from 'pg'

import { loadAccount } from '../src/db/account.ts'

const pool = new Pool({ connectionString: process.env.DATABASE_URL })

try {
	console.log(await loadAccount(pool))
} finally {
	await pool.end()
}
