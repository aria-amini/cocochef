// Which migrations can run while older code still uses the database. The beta
// site and the real one share production's, and beta's deploy migrates it
// first, so a migration may only add what the older code can ignore.
//
// Only statements known to be safe pass, so an unusual one is refused rather
// than missed. Once neither site uses a column, the migration that drops it says
// so with a first line of `-- allow-breaking: <why it's safe now>`.
const allowBreaking = /^\s*-- allow-breaking: \S/

const name = String.raw`(?:"[^"]+"|\w+)`

const createTable = new RegExp(
	String.raw`^create table (?:if not exists )?(${name}) ?\(`,
	'i',
)

const alterTable = new RegExp(String.raw`^alter table (${name}) (.*)$`, 'i')

const uniqueIndex = new RegExp(
	String.raw`^create unique index (?:concurrently )?(?:if not exists )?${name} on (${name})`,
	'i',
)

const addColumn = new RegExp(
	String.raw`^add column (?:if not exists )?(${name}) `,
	'i',
)

const foreignKey = new RegExp(
	String.raw`^add constraint ${name} foreign key ?\((${name})\) references `,
	'i',
)

const alwaysSafe =
	/^(create index|create extension|create type|create sequence|alter type \S+ add value) /i

// A new column older code doesn't fill has to do without a value.
function addsOptionalColumn(change: string) {
	return (
		/^add column /i.test(change) &&
		// A comma outside brackets starts a second change, which goes unread.
		!change.replace(/\([^()]*\)/g, '').includes(',') &&
		!/ (unique|primary key|references|check)\b/i.test(change) &&
		(!/ not null\b/i.test(change) || / default /i.test(change))
	)
}

// The statements in a migration that could break code from before it.
export function breakingStatements(sql: string) {
	if (allowBreaking.test(sql)) return []

	const statements = sql
		.replace(/--.*$/gm, '')
		.split(';')
		.map((statement) => statement.replace(/\s+/g, ' ').trim())
		.filter(Boolean)

	// The tables this migration makes, and the columns it gives others.
	const added = new Set<string>()

	return statements.filter((statement) => {
		const created = createTable.exec(statement)?.[1]

		if (created) {
			added.add(created)

			return false
		}

		if (alwaysSafe.test(statement)) return false

		// Any rule can go on a table nothing else knows of yet.
		const indexed = uniqueIndex.exec(statement)?.[1]

		if (indexed) return !added.has(indexed)

		const [, table, change] = alterTable.exec(statement) ?? []

		if (!table || !change) return true

		if (added.has(table)) return false

		// Older code leaves a new column empty, which any reference allows.
		const linked = foreignKey.exec(change)?.[1]

		if (linked) return !added.has(`${table}.${linked}`)

		if (!addsOptionalColumn(change)) return true

		added.add(`${table}.${addColumn.exec(change)?.[1]}`)

		return false
	})
}
