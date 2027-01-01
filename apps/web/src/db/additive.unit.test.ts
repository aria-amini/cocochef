import { describe, expect, test } from 'vite-plus/test'

import { breakingStatements } from './additive'

describe('migrations two versions of the app can share', () => {
	test.each([
		'CREATE TABLE "a" ("id" text PRIMARY KEY);--> statement-breakpoint\nALTER TABLE "a" ADD CONSTRAINT "a_fk" FOREIGN KEY ("id") REFERENCES "b"("id") ON DELETE CASCADE;\nCREATE UNIQUE INDEX "a_i" ON "a" ("id");',
		'CREATE INDEX "b_i" ON "b" ("id");',
		'ALTER TABLE "b" ADD COLUMN "note" text;',
		'ALTER TABLE "b" ADD COLUMN "price" numeric(10, 2);',
		`ALTER TABLE "b" ADD COLUMN "links" text[] DEFAULT '{}' NOT NULL;`,
		'ALTER TABLE "b" ADD COLUMN "a_id" text;\nALTER TABLE "b" ADD CONSTRAINT "b_fk" FOREIGN KEY ("a_id") REFERENCES "a"("id") ON DELETE SET NULL;',
		'CREATE TABLE "a" ("id" text PRIMARY KEY);\nCREATE TABLE "c" ("a_id" text REFERENCES "a"("id"));',
		`ALTER TABLE "b" ADD COLUMN "note" text DEFAULT 'a; b -- it''s, c' NOT NULL;`,
		'CREATE TABLE "c" ("id" text PRIMARY KEY, "price" numeric(10, 2) NOT NULL, "b_id" text);\nALTER TABLE "c" ADD CONSTRAINT "c_fk" FOREIGN KEY ("b_id") REFERENCES "b"("id") ON DELETE SET NULL;',
		'CREATE TABLE "c" ("id" text NOT NULL, "b_id" text REFERENCES "b"("id") ON DELETE SET NULL);',
		'CREATE TABLE "c" ("b_id" text NOT NULL REFERENCES "b"("id") ON DELETE CASCADE);',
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
		'CREATE TABLE "c" ("b_id" text NOT NULL REFERENCES "b"("id") ON DELETE SET NULL);',
		'CREATE TABLE "c" ("id" text, "b_id" text NOT NULL);\nALTER TABLE "c" ADD CONSTRAINT "c_fk" FOREIGN KEY ("b_id") REFERENCES "b"("id") ON DELETE SET NULL;',
		'CREATE TABLE "c" ("id" text, "b_id" text, CONSTRAINT "c_pk" PRIMARY KEY("id","b_id"));\nALTER TABLE "c" ADD CONSTRAINT "c_fk" FOREIGN KEY ("b_id") REFERENCES "b"("id") ON DELETE SET NULL;',
		'CREATE TABLE "c" ("b_id" text);\nALTER TABLE "c" ADD CONSTRAINT "c_fk" FOREIGN KEY ("b_id") REFERENCES "b"("id") ON DELETE SET NULL;\nALTER TABLE "c" ALTER COLUMN "b_id" SET NOT NULL;',
		'ALTER TABLE "c" ADD COLUMN "b_id" text DEFAULT \'x\' NOT NULL;\nALTER TABLE "c" ADD CONSTRAINT "c_fk" FOREIGN KEY ("b_id") REFERENCES "b"("id") ON DELETE SET NULL;',
		`CREATE INDEX "b_i" ON "b" ((coalesce("note", '--'))); DROP TABLE "b";`,
		`CREATE INDEX "b_i" ON "b" ((coalesce("note", E'\\''))); DROP TABLE "b"; --'`,
		'CREATE INDEX "b_i" ON "b" ((coalesce("note", $$--$$))); DROP TABLE "b";',
		'CREATE TABLE IF NOT EXISTS "b" ("id" text);\nALTER TABLE "b" DROP COLUMN "note";',
		'ALTER TABLE "b" ADD COLUMN IF NOT EXISTS "a_id" text;\nALTER TABLE "b" ADD CONSTRAINT "b_fk" FOREIGN KEY ("a_id") REFERENCES "a"("id") ON DELETE CASCADE;',
		'ALTER TABLE "b" ADD COLUMN "a_id" text;\nALTER TABLE "b" ADD CONSTRAINT "b_fk" FOREIGN KEY ("a_id") REFERENCES "a"("id") ON DELETE CASCADE, DROP COLUMN "old";',
		'CREATE TABLE "c" ("b_id" text REFERENCES "b"("id"));',
		'CREATE TABLE "c" ("b_id" text REFERENCES "b"("id") ON DELETE RESTRICT, "d_id" text REFERENCES "d"("id") ON DELETE CASCADE);',
		'ALTER TABLE "b" ADD COLUMN "a_id" text;\nALTER TABLE "b" ADD CONSTRAINT "b_fk" FOREIGN KEY ("a_id") REFERENCES "a"("id");',
	])('refuses %s', (sql) => {
		expect(breakingStatements(sql)).toHaveLength(1)
	})
})
