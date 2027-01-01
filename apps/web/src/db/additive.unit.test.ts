import { describe, expect, test } from 'vite-plus/test'

import { breakingStatements } from './additive'

describe('migrations two versions of the app can share', () => {
	test.each([
		'CREATE TABLE "a" ("id" text PRIMARY KEY);--> statement-breakpoint\nALTER TABLE "a" ADD CONSTRAINT "a_fk" FOREIGN KEY ("id") REFERENCES "b"("id");\nCREATE UNIQUE INDEX "a_i" ON "a" ("id");',
		'CREATE INDEX "b_i" ON "b" ("id");',
		'ALTER TABLE "b" ADD COLUMN "note" text;',
		'ALTER TABLE "b" ADD COLUMN "price" numeric(10, 2);',
		`ALTER TABLE "b" ADD COLUMN "links" text[] DEFAULT '{}' NOT NULL;`,
		'ALTER TABLE "b" ADD COLUMN "a_id" text;\nALTER TABLE "b" ADD CONSTRAINT "b_fk" FOREIGN KEY ("a_id") REFERENCES "a"("id");',
		'-- allow-breaking: nothing has read it since #200\nALTER TABLE "b" DROP COLUMN "old";',
	])('lets through %s', (sql) => {
		expect(breakingStatements(sql)).toEqual([])
	})

	test.each([
		'ALTER TABLE "b" DROP COLUMN "note";',
		'ALTER TABLE "b" RENAME COLUMN "note" TO "notes";',
		'ALTER TABLE "b" ADD COLUMN "note" text NOT NULL;',
		'ALTER TABLE "b" ADD COLUMN "note" text, DROP COLUMN "old";',
		'ALTER TABLE "b" ALTER COLUMN "note" SET NOT NULL;',
		'ALTER TABLE "b" ADD CONSTRAINT "b_fk" FOREIGN KEY ("note") REFERENCES "a"("id");',
		'ALTER TABLE "b" ADD CONSTRAINT "b_u" UNIQUE("note");',
		'CREATE UNIQUE INDEX "b_i" ON "b" ("note");',
		'DROP TABLE "b";',
		'UPDATE "b" SET "note" = null;',
		'-- allow-breaking:\nDROP TABLE "b";',
	])('refuses %s', (sql) => {
		expect(breakingStatements(sql)).toHaveLength(1)
	})
})
