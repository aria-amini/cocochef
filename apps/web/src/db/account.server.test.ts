import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

import { expect, test } from '@tests/support/fixtures/db'
import { sql } from 'drizzle-orm'

import { loadAccountRows } from './account'

// Two cooks, 'me' and 'them', with everything of theirs marked 'hidden', and
// rows of mine that point at them.
const seed = sql`
	insert into "user" (id, name, email, image, email_verified, created_at, updated_at) values
		('me', 'Me', 'me@example.com', 'avatars/me-1', true, now(), now()),
		('them', 'hidden', 'hidden@example.com', null, true, now(), now());
	insert into account (id, user_id, account_id, provider_id, access_token, refresh_token, id_token, password, created_at, updated_at) values
		('a-me', 'me', 'google-me', 'google', 'secret', 'secret', 'secret', 'secret', now(), now()),
		('a-them', 'them', 'hidden', 'google', 'secret', 'secret', 'secret', 'secret', now(), now());
	insert into session (id, user_id, token, expires_at, created_at, updated_at) values
		('s-me', 'me', 'secret', now(), now(), now());
	insert into recipes (id, user_id, forked_from_id, title, image_url, source_url, created_at) values
		('web', null, null, 'Web', null, 'https://example.com/web', now()),
		('hidden-web', null, null, 'hidden', null, 'https://example.com/hidden', now()),
		('hidden-recipe', 'them', null, 'hidden', 'recipes/them-1', null, now()),
		('mine', 'me', 'web', 'Mine', 'recipes/me-1', null, now()),
		('copy', 'me', 'hidden-recipe', 'Copy', 'recipes/them-1', null, now());
	insert into recipe_steps (id, recipe_id, position, text) values
		('st-web', 'web', 0, 'boil'), ('st-mine', 'mine', 0, 'fry'),
		('st-hidden', 'hidden-recipe', 0, 'hidden');
	insert into meal_tags (key, meal, model, tagged_at) values
		('recipe:mine', true, 'm', now()), ('recipe:hidden-recipe', true, 'hidden', now());
	insert into shelf_recipes (id, user_id, recipe_id, notes, added_at) values
		('sh-web', 'me', 'web', 'good', now()), ('sh-mine', 'me', 'mine', null, now()),
		('sh-copy', 'me', 'copy', null, now()),
		('sh-hidden', 'me', 'hidden-recipe', 'hidden', now()),
		('sh-them', 'them', 'web', 'hidden', now());
	insert into cooked_meals (id, user_id, recipe_id) values
		('c-web', 'me', 'web'), ('c-hidden', 'me', 'hidden-recipe');
	insert into pantry_items (id, user_id, name, category, created_at) values
		('p-me', 'me', 'salt', 'spices', now()), ('p-them', 'them', 'hidden', 'spices', now());
	insert into grocery_items (id, user_id, text, category, recipe_id, recipe_title, stocked_id, created_at) values
		('g-me', 'me', 'salt', 'spices', 'hidden-recipe', 'hidden', 'p-me', now()),
		('g-them', 'them', 'hidden', 'spices', null, null, null, now());
	insert into grocery_item_recipes (item_id, recipe_id) values
		('g-me', 'web'), ('g-me', 'hidden-recipe'), ('g-them', 'web');
	insert into sharing_profiles (user_id, handle, display_name) values
		('me', 'me', 'Me'), ('them', 'hidden', 'hidden');
	insert into recipe_shares (id, user_id, recipe_id, slug, token, created_at) values
		('r-me', 'me', 'mine', 'mine', 'secret', now()),
		('r-them', 'them', 'hidden-recipe', 'hidden', 'secret-2', now());
	insert into grocery_shares (user_id, token, created_at) values ('me', 'secret', now());`

const owned = [
	'account',
	'recipes',
	'shelf_recipes',
	'cooked_meals',
	'pantry_items',
	'grocery_items',
	'sharing_profiles',
	'recipe_shares',
]

test('copies one cook alone, and refreshes them without touching anyone else', async ({
	db,
}) => {
	const folder = await mkdtemp(join(tmpdir(), 'account-'))

	const file = join(folder, 'account.jsonl.gz')

	const contents = async (user: string) =>
		Object.fromEntries(
			await Promise.all(
				owned.map(async (table) => {
					const { rows } = await db.execute(
						sql`select to_jsonb(t) as row from ${sql.identifier(table)} t
							where user_id = ${user} order by to_jsonb(t)::text`,
					)

					return [table, rows.map(({ row }) => row)] as const
				}),
			),
		)

	try {
		await db.execute(seed)
		await db.execute(sql`select set_config('cocochef.account', 'me', false)`)

		const { rows: lines } = await db.$client.query<{ line: object }>(
			await readFile(join(import.meta.dirname, 'account.sql'), 'utf8'),
		)

		const saved = lines.map(({ line }) => JSON.stringify(line))

		expect(saved.join('\n')).not.toMatch(/hidden|them|secret/)
		await writeFile(file, gzipSync(saved.join('\n')))

		// A development database where someone signed in before it was loaded, and
		// the same page is a recipe under another id.
		await db.execute(sql`delete from "user"; delete from recipes;
			insert into "user" (id, name, email, email_verified, created_at, updated_at) values
				('early', 'Me', 'me@example.com', true, now(), now()),
				('local', 'Local', 'local@example.com', true, now(), now());
			insert into recipes (id, user_id, title, source_url, created_at) values
				('web-here', null, 'Web', 'https://example.com/web', now()),
				('local-recipe', 'local', 'Local', null, now());
			insert into shelf_recipes (id, user_id, recipe_id, added_at) values
				('sh-local', 'local', 'web-here', now());
			insert into pantry_items (id, user_id, name, category, created_at) values
				('p-local', 'local', 'flour', 'baking', now());`)

		const local = await contents('local')

		await loadAccountRows(db.$client, file)

		const first = await contents('me')

		expect(
			Object.fromEntries(
				Object.entries(first).map(([table, rows]) => [table, rows.length]),
			),
		).toEqual({
			account: 1,
			recipes: 2,
			shelf_recipes: 3,
			cooked_meals: 1,
			pantry_items: 1,
			grocery_items: 1,
			sharing_profiles: 1,
			recipe_shares: 1,
		})
		expect(first.recipes).toContainEqual(
			expect.objectContaining({ id: 'mine', forked_from_id: 'web-here' }),
		)
		expect(first.cooked_meals).toContainEqual(
			expect.objectContaining({ recipe_id: 'web-here' }),
		)

		// Changed here since, and signed in.
		await db.execute(sql`update recipes set title = 'Changed' where id = 'mine';
			delete from pantry_items where id = 'p-me';
			insert into recipes (id, user_id, title, created_at) values ('extra', 'me', 'Extra', now());
			insert into session (id, user_id, token, expires_at, created_at, updated_at)
				values ('s-dev', 'me', 'dev', now(), now(), now());`)
		await loadAccountRows(db.$client, file)

		expect(await contents('me')).toEqual(first)
		expect(await contents('local')).toEqual(local)

		const { rows: left } = await db.execute(
			sql`select (select count(*)::int from "user") as users,
				(select count(*)::int from session) as sessions,
				(select count(*)::int from recipes) as recipes`,
		)

		expect(left).toEqual([{ users: 2, sessions: 1, recipes: 4 }])

		// A branch from before a table and a column. Other tests use this database,
		// so both come back.
		await db.execute(sql`alter table cooked_meals rename to cooked_later;
			alter table pantry_items rename brand to brand_later`)

		try {
			const { skipped } = await loadAccountRows(db.$client, file)

			expect(skipped).toContain('pantry_items.brand')
			expect(skipped).toContain('cooked_meals.id')
		} finally {
			await db.execute(sql`alter table cooked_later rename to cooked_meals;
				alter table pantry_items rename brand_later to brand`)
		}
	} finally {
		await rm(folder, { recursive: true })
	}
})

test('leaves beta one cook and the recipes everyone can search', async ({
	db,
}) => {
	await db.execute(
		sql`delete from "user"; delete from recipes; delete from meal_tags`,
	)
	await db.execute(seed)

	const script = await readFile(
		join(import.meta.dirname, 'only-mine.sql'),
		'utf8',
	)

	const client = await db.$client.connect()

	try {
		// A page only they have, and what its recipe was tagged.
		await client.query(`
			insert into recipes (id, user_id, title, source_url, created_at)
				values ('theirs', 'them', 'hidden', 'https://example.com/hidden-page', now());
			insert into meal_tags (key, meal, model, tagged_at)
				values ('https://example.com/hidden-page', true, 'm', now())`)

		const keep = (cook: string) =>
			client.query(`select set_config('cocochef.account', $1, false)`, [cook])

		await keep('nobody')
		await expect(client.query(script)).rejects.toThrow('no such cook')
		await keep('me')
		await client.query(script)

		const { rows: tables } = await client.query<{ name: string }>(
			`select table_name as name from information_schema.tables
			where table_schema = 'public'`,
		)

		const left: string[] = []

		for (const { name } of tables) {
			const { rows } = await client.query<{ row: string }>(
				`select to_jsonb(t)::text as row from "${name}" t`,
			)

			left.push(...rows.map(({ row }) => `${name} ${row}`))
		}

		// A page's recipe is everyone's, whoever brought it.
		const others = left.filter((row) => !row.includes('"hidden-web"'))

		expect(others.join('\n')).not.toMatch(/hidden|them|secret/)
		expect(
			await db.execute(sql`select id from recipes order by id`),
		).toMatchObject({
			rows: [
				{ id: 'copy' },
				{ id: 'hidden-web' },
				{ id: 'mine' },
				{ id: 'web' },
			],
		})
		expect(
			left.filter((row) => /^(pantry|grocery)_items /.test(row)),
		).toHaveLength(2)
	} finally {
		client.release(true)
	}
})
