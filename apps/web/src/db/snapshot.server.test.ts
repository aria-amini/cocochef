import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

import { expect, test } from '@tests/support/fixtures/db'
import { sql } from 'drizzle-orm'

import { loadRecipeFixture } from './fixtures/load'
import { loadRecipeSnapshot, saveRecipeSnapshot } from './snapshot'

test('saves only catalogue recipes, and restores them whatever the branch changed', async ({
	db,
}) => {
	const folder = await mkdtemp(join(tmpdir(), 'recipe-snapshot-'))

	const file = join(folder, 'snapshot.jsonl.gz')

	try {
		await loadRecipeFixture(db.$client)

		const { rows: before } = await db.execute(
			sql`select count(*)::int as n from recipes
				where source_url ~ '(americastestkitchen|bonappetit|epicurious|bbcgoodfood)\\.com/'`,
		)

		await db.execute(sql`insert into recipe_pages (recipe_id, ratings_read_at)
			select id, now() from recipes limit 1`)
		await db.execute(sql`insert into recipe_rating_counts (recipe_id, read_on, count)
			select id, current_date, 5 from recipes limit 1`)

		const contents = () =>
			Promise.all(
				[
					'recipes',
					'recipe_ingredients',
					'recipe_steps',
					'recipe_pages',
					'recipe_rating_counts',
					'meal_tags',
				].map(async (table) => {
					const { rows } = await db.execute(
						sql`select to_jsonb(t) as row from ${sql.identifier(table)} t order by to_jsonb(t)::text`,
					)

					return { table, rows }
				}),
			)

		const restorable = await contents()

		await db.execute(sql`insert into "user" (id, name, email, email_verified, created_at, updated_at)
			values ('cook', 'Cook', 'cook@example.com', true, now(), now())`)
		await db.execute(sql`insert into recipes (id, user_id, title, source_url, created_at) values
			('own-copy', 'cook', 'private copy', 'https://bonappetit.com/recipe/private', now()),
			('pasted', null, 'private import', 'https://blog.example.com/private', now())`)
		await db.execute(sql`insert into recipe_steps (id, recipe_id, position, text) values
			('own-step', 'own-copy', 0, 'private step'), ('pasted-step', 'pasted', 0, 'private step')`)

		await db.execute(sql`alter table recipes add column gone text`)

		const saved = await saveRecipeSnapshot(db.$client, file)

		expect(saved).toBe(before[0]?.n)
		expect(gunzipSync(await readFile(file)).toString()).not.toContain('private')

		await db.execute(sql`delete from recipes`)
		await db.execute(sql`delete from meal_tags`)
		await db.execute(sql`alter table recipes drop column gone`)

		expect(await loadRecipeSnapshot(db.$client, file)).toEqual({
			added: saved,
			skipped: ['recipes.gone'],
		})
		expect(await contents()).toEqual(restorable)
		expect((await loadRecipeSnapshot(db.$client, file)).added).toBe(0)
	} finally {
		await rm(folder, { recursive: true })
	}
})
