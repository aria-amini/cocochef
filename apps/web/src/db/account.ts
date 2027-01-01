// Aria's own account in development databases, as it stood in the newest
// nightly backup, so a dev site shows a real kitchen. mise-tasks/backup.sh
// saves it on the home server, outside the repo: what account.sql picks from
// the backup, and the account's uploaded photos. Other machines have neither.
//
// The fixture step of a deploy must never load this file: it imports the S3
// client, which a deploy prunes.
import { join } from 'node:path'

import type { Pool, PoolClient } from 'pg'

import { bucket, copyMissing, folder } from './photos.ts'
import {
	accountFile,
	accountFolder,
	type Chunk,
	readChunks,
	sharedColumns,
} from './snapshot.ts'

export const accountPhotos = join(accountFolder, 'photos')

type Rows = Chunk['rows']

// What hangs off a recipe, and what belongs to the cook. Each is emptied of the
// account's rows and filled again.
const recipeParts = [
	'recipe_ingredients',
	'recipe_steps',
	'recipe_pages',
	'recipe_rating_counts',
]

const belongings = [
	'account',
	'shelf_recipes',
	'pantry_items',
	'grocery_items',
	'grocery_item_recipes',
	'cook_plans',
	'cooking_progress',
	'cooked_meals',
	'sharing_profiles',
	'recipe_shares',
]

async function insert(
	client: PoolClient,
	table: string,
	rows: Rows,
	skipped: Set<string>,
	onConflict: 'fail' | 'keep' | 'replace' = 'fail',
) {
	const columns = await sharedColumns(client, { table, rows }, skipped)

	if (!columns.length) return

	const list = columns.map((column) => `"${column}"`).join(', ')

	const replaced = columns.map((column) => `"${column}" = excluded."${column}"`)

	await client.query(
		`insert into "${table}" (${list})
		select ${list} from jsonb_populate_recordset(null::"${table}", $1::jsonb)
		${
			{
				fail: '',
				keep: 'on conflict do nothing',
				replace: `on conflict (id) do update set ${replaced.join(', ')}`,
			}[onConflict]
		}`,
		[JSON.stringify(rows)],
	)
}

const ids = (rows: Rows) => rows.map(({ id }) => id)

// Makes the account in the database match the saved one, all or none. What was
// done to it there since is undone, except that it stays signed in; the other
// accounts keep everything.
export async function loadAccountRows(pool: Pool, file = accountFile) {
	const chunks = await readChunks(file)

	const saved = (table: string): Rows =>
		chunks.find((chunk) => chunk.table === table)?.rows ?? []

	const [cook] = saved('user')

	if (!cook) throw new Error('The saved account is empty.')

	const client = await pool.connect()

	const skipped = new Set<string>()

	let committed = false

	try {
		await client.query('begin')

		const { rows: tables } = await client.query<{ name: string }>(
			`select table_name as name from information_schema.tables
			where table_schema = 'public'`,
		)

		// A branch can be older than a table.
		const exists = (table: string) => tables.some(({ name }) => name === table)

		// Signing in before the account was here made a second one of the same
		// person, which holds the address and the Google account this one needs.
		await client.query(
			`delete from "user" where id <> $1 and (email = $2 or id in (
				select user_id from account where (provider_id, account_id) in (
					select provider_id, account_id
					from jsonb_populate_recordset(null::account, $3::jsonb))))`,
			[cook.id, cook.email, JSON.stringify(saved('account'))],
		)
		await insert(client, 'user', [cook], skipped, 'replace')

		const shared = saved('recipes').filter(({ user_id }) => user_id === null)
		const own = saved('recipes').filter(({ user_id }) => user_id !== null)

		const { rows: here } = await client.query<{ id: string; url: string }>(
			`select id, source_url as url from recipes
			where user_id is null and (id = any($1) or source_url = any($2))`,
			[ids(shared), shared.map(({ source_url }) => source_url)],
		)

		// A shared recipe this database already has stays as it is, and can go by
		// another id than in production.
		const idByUrl = new Map(here.map(({ id, url }) => [url, id]))

		const idHere = new Map(
			shared.map(({ id, source_url }) => [
				id,
				idByUrl.get(source_url ?? '') ?? id,
			]),
		)

		const pointed = (rows: Rows) =>
			rows.map((row) => ({
				...row,
				...(row.recipe_id && {
					recipe_id: idHere.get(row.recipe_id) ?? row.recipe_id,
				}),
				...(row.forked_from_id && {
					forked_from_id: idHere.get(row.forked_from_id) ?? row.forked_from_id,
				}),
			}))

		const known = new Set(here.map(({ id }) => id))

		const added = shared.filter(({ id }) => !known.has(idHere.get(id) ?? ''))

		await insert(client, 'recipes', added, skipped)
		await client.query(
			'delete from recipes where user_id = $1 and id <> all($2)',
			[cook.id, ids(own)],
		)
		await insert(client, 'recipes', pointed(own), skipped, 'replace')

		const filled = new Set(ids([...added, ...own]))

		for (const table of recipeParts.filter(exists)) {
			await client.query(`delete from ${table} where recipe_id = any($1)`, [
				ids(own),
			])
			await insert(
				client,
				table,
				saved(table).filter(
					({ recipe_id }) => recipe_id && filled.has(recipe_id),
				),
				skipped,
			)
		}

		await insert(client, 'meal_tags', saved('meal_tags'), skipped, 'keep')

		// The recipes a grocery line is for go with the line.
		for (const table of belongings.filter(exists))
			if (table !== 'grocery_item_recipes')
				await client.query(`delete from ${table} where user_id = $1`, [cook.id])

		for (const table of belongings)
			await insert(client, table, pointed(saved(table)), skipped)

		await client.query('commit')
		committed = true
	} finally {
		// Closing the connection undoes whatever wasn't committed.
		client.release(!committed)
	}

	return { recipes: saved('shelf_recipes').length, skipped: [...skipped] }
}

// The account and its photos, into this worktree's database and bucket. Returns
// what to tell the person who ran it.
export async function loadAccount(pool: Pool) {
	if (process.env.APP_ENV !== 'development')
		throw new Error('The account is only for development databases.')

	const { recipes, skipped } = await loadAccountRows(pool)

	const storage = bucket(process.env)

	await storage.create()

	const photos = await copyMissing(folder(accountPhotos), storage)

	return [
		`Your account: loaded, with ${recipes} recipes on its shelf and ${photos} new photos.`,
		...(skipped.length
			? [`Not in this branch's schema: ${skipped.join(', ')}`]
			: []),
	].join('\n')
}
