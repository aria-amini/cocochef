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
	String.raw`^create table (if not exists )?(${name}) ?\(`,
	'i',
)

const alterTable = new RegExp(String.raw`^alter table (${name}) (.*)$`, 'i')

const uniqueIndex = new RegExp(
	String.raw`^create unique index (?:concurrently )?(?:if not exists )?${name} on (${name})`,
	'i',
)

const addColumn = new RegExp(
	String.raw`^add column (?!if not exists )(${name}) `,
	'i',
)

const foreignKey = new RegExp(
	String.raw`^add constraint ${name} foreign key ?\((${name})\) references `,
	'i',
)

const reference = new RegExp(
	String.raw`^ ?(${name}) ?(?:\([^()]*\))?(?: on update (?:no action|restrict|cascade))?( on delete (?:cascade|set null)\b)?`,
	'i',
)

const alwaysSafe =
	/^(create index|create extension|create type|create sequence|alter type \S+ add value) /i

// The migration without its comments, and with its strings emptied, so nothing
// inside either reads as SQL. Undefined if it uses quoting this can't follow.
function bare(sql: string) {
	let followed = true

	const text = sql.replace(
		/'(?:[^']|'')*'|"[^"]*"|--.*|\/\*|['"$]/g,
		(token) => {
			if (token.startsWith('--')) return ''

			if (/^'[^\\]*'$/.test(token)) return "''"

			if (/^"\w+"$/.test(token)) return token

			followed = false

			return token
		},
	)

	return followed ? text : undefined
}

// Splits at the commas outside brackets.
function parts(text: string) {
	const found = ['']

	let depth = 0

	for (const char of text) {
		if (char === '(') depth++

		if (char === ')') depth--

		if (char === ',' && !depth) found.push('')
		else found[found.length - 1] += char
	}

	return found.map((part) => part.trim())
}

// The table a statement makes or changes, and each column, rule or change in it.
function read(statement: string) {
	const [, , created] = createTable.exec(statement) ?? []

	const [, altered, change = ''] = alterTable.exec(statement) ?? []

	const body = created
		? statement.slice(statement.indexOf('(') + 1, statement.lastIndexOf(')'))
		: change

	return { table: created ?? altered ?? '', items: parts(body) }
}

const words = (text: string) => text.toLowerCase().match(/\w+/g) ?? []

const columnKey = (table: string, column: string) =>
	[...words(table), column].join('.')

// The columns that can't be empty. It takes every word of a part that says so,
// which at worst refuses a migration that was fine.
function requiredColumns(statements: string[]) {
	return new Set(
		statements.flatMap((statement) => {
			const { table, items } = read(statement)

			return items
				.filter((item) => /\b(not null|primary key)\b/i.test(item))
				.flatMap(words)
				.map((word) => columnKey(table, word))
		}),
	)
}

// Older code deletes rows without knowing what now points at them, so the
// database has to delete the new rows or empty their reference itself.
function blocksDeletes(
	statement: string,
	added: Set<string>,
	required: Set<string>,
) {
	const { table, items } = read(statement)

	return items.some((item) => {
		const [source = '', ...targets] = item.split(/\breferences\b/i)

		return targets.some((target) => {
			const [, parent = '', clears] = reference.exec(target) ?? []

			if (added.has(parent)) return false

			if (!clears) return true

			if (/cascade/i.test(clears)) return false

			const columns =
				/\bforeign key ?\(([^()]*)\)/i.exec(source)?.[1] ??
				/^(?:add (?:column )?(?:if not exists )?)?("?\w+)/i.exec(source)?.[1] ??
				''

			return words(columns).some((column) =>
				required.has(columnKey(table, column)),
			)
		})
	})
}

// A new column older code doesn't fill has to do without a value.
function addsOptionalColumn(change: string) {
	return (
		/^add column /i.test(change) &&
		!/ (unique|primary key|references|check)\b/i.test(change) &&
		(!/ not null\b/i.test(change) || / default /i.test(change))
	)
}

// The statements in a migration that could break code from before it.
export function breakingStatements(sql: string) {
	if (allowBreaking.test(sql)) return []

	const text = bare(sql)

	if (text === undefined) return [sql.trim()]

	const statements = text
		.split(';')
		.map((statement) => statement.replace(/\s+/g, ' ').trim())
		.filter(Boolean)

	// The tables this migration makes, and the columns it gives others. One made
	// only `if not exists` may be older, so it doesn't count.
	const added = new Set<string>()

	const required = requiredColumns(statements)

	return statements.filter((statement) => {
		const [, maybeOlder, created] = createTable.exec(statement) ?? []

		if (created) {
			if (!maybeOlder) added.add(created)

			return blocksDeletes(statement, added, required)
		}

		if (alwaysSafe.test(statement)) return false

		// Any rule can go on a table nothing else knows of yet.
		const indexed = uniqueIndex.exec(statement)?.[1]

		if (indexed) return !added.has(indexed)

		const [, table, change] = alterTable.exec(statement) ?? []

		if (!table || !change) return true

		if (blocksDeletes(statement, added, required)) return true

		if (added.has(table)) return false

		if (parts(change).length > 1) return true

		// Older code leaves a new column empty, which any reference allows.
		const linked = foreignKey.exec(change)?.[1]

		if (linked) return !added.has(`${table}.${linked}`)

		if (!addsOptionalColumn(change)) return true

		const column = addColumn.exec(change)?.[1]

		if (column) added.add(`${table}.${column}`)

		return false
	})
}
