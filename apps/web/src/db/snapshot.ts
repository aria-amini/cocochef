// The whole shared recipe catalogue in one file, so a new worktree's database
// holds as many recipes as production without ever reaching it. It is saved
// from a development database and kept outside the repo.
//
// Only what is listed here is ever saved: shared recipes from the sites the
// catalogue is seeded from, and the rows that hang off them. A page a cook
// imported from elsewhere is a shared recipe too, but says what they cook, so
// it stays out. So does web_recipe_links, which gains a row when a recipe is
// first opened.
//
// `vp run db:migrate` runs this as plain Node, so it imports only Node builtins
// and `pg`, never app code.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

import type { Pool, PoolClient } from 'pg'

const savedFolder = join(homedir(), '.local/share/cocochef')

export const snapshotFile = join(savedFolder, 'recipe-snapshot.jsonl.gz')

// Aria's own account (account.ts).
export const accountFolder = join(savedFolder, 'account')

export const accountFile = join(accountFolder, 'account.jsonl.gz')

const catalogueSites =
	'^https?://(www\\.)?(americastestkitchen|bonappetit|epicurious|bbcgoodfood)\\.com/'

// Recipes come first: the other rows point at them.
const tables = [
	{ name: 'recipes', recipe: 'id' },
	{ name: 'recipe_ingredients', recipe: 'recipe_id' },
	{ name: 'recipe_steps', recipe: 'recipe_id' },
	{ name: 'recipe_pages', recipe: 'recipe_id' },
	{ name: 'recipe_rating_counts', recipe: 'recipe_id' },
	{ name: 'meal_tags', recipe: null },
] as const

// A row as the database has it. Only the columns read here are named.
type Row = {
	id?: string
	user_id?: string | null
	email?: string
	recipe_id?: string | null
	forked_from_id?: string | null
	source_url?: string | null
}

export type Chunk = { table: string; rows: Row[] }

const chunkSize = 5000

export async function saveRecipeSnapshot(pool: Pool, file = snapshotFile) {
	const client = await pool.connect()

	const lines: string[] = []

	let saved = 0

	try {
		await client.query(
			'begin transaction isolation level repeatable read read only',
		)

		for (const { name, recipe } of tables) {
			const { rows } = await client.query<{ row: Chunk['rows'][number] }>(
				`select to_jsonb(t) as row from ${name} t
				where ${recipe ? `t.${recipe}` : 't.key'} in (
					select ${recipe ? 'id' : 'source_url'} from recipes
					where user_id is null and source_url ~ $1
				)`,
				[catalogueSites],
			)

			if (name === 'recipes') saved = rows.length

			for (let at = 0; at < rows.length; at += chunkSize) {
				const chunk: Chunk = {
					table: name,
					rows: rows.slice(at, at + chunkSize).map(({ row }) => row),
				}

				lines.push(JSON.stringify(chunk))
			}
		}
	} finally {
		// Closing the connection ends the transaction, even one that broke.
		client.release(true)
	}

	// Renamed into place, so a worktree loading meanwhile never reads half of it.
	const partial = `${file}.${process.pid}`

	await mkdir(dirname(file), { recursive: true })
	await writeFile(partial, gzipSync(lines.join('\n')))
	await rename(partial, file)

	return saved
}

export async function readChunks(file: string) {
	return gunzipSync(await readFile(file))
		.toString()
		.split('\n')
		.filter(Boolean)
		.map((line): Chunk => JSON.parse(line))
}

// The columns to fill from saved rows: those the branch's table has too. The
// rest are added to `skipped`.
export async function sharedColumns(
	client: PoolClient,
	{ table, rows }: Chunk,
	skipped: Set<string>,
) {
	const { rows: known } = await client.query<{ column: string }>(
		`select column_name as column from information_schema.columns
		where table_schema = 'public' and table_name = $1`,
		[table],
	)

	const branch = new Set(known.map(({ column }) => column))

	const saved = Object.keys(rows[0] ?? {})

	for (const column of saved)
		if (!branch.has(column)) skipped.add(`${table}.${column}`)

	return saved.filter((column) => branch.has(column))
}

// Adds the snapshot's recipes that the database doesn't have yet, all or none.
// The branch's schema can differ from the snapshot's: only columns both have
// are filled, and the rest are returned as skipped.
export async function loadRecipeSnapshot(pool: Pool, file = snapshotFile) {
	const chunks = await readChunks(file)

	const client = await pool.connect()

	const skipped = new Set<string>()

	let added = 0

	let committed = false

	try {
		await client.query('begin')
		await client.query(
			'create temp table added_recipes (id text primary key) on commit drop',
		)

		for (const { name, recipe } of tables) {
			for (const chunk of chunks.filter(({ table }) => table === name)) {
				const { rows } = chunk

				const columns = await sharedColumns(client, chunk, skipped)

				if (!columns.length) continue

				const list = columns.map((column) => `"${column}"`).join(', ')

				const from = `select ${list}
					from jsonb_populate_recordset(null::${name}, $1::jsonb)`

				if (name === 'recipes') {
					const { rowCount } = await client.query(
						`with added as (
							insert into recipes (${list}) ${from}
							on conflict do nothing returning id
						)
						insert into added_recipes select id from added`,
						[JSON.stringify(rows)],
					)

					added += rowCount ?? 0
				} else {
					await client.query(
						`insert into ${name} (${list}) ${from}
						${recipe ? `where ${recipe} in (select id from added_recipes)` : ''}
						on conflict do nothing`,
						[JSON.stringify(rows)],
					)
				}
			}
		}

		// Before the commit, so that a failure here leaves nothing behind.
		await client.query('analyze')
		await client.query('commit')
		committed = true
	} finally {
		// Closing the connection undoes whatever wasn't committed.
		client.release(!committed)
	}

	return { added, skipped: [...skipped] }
}
