// Says what a pull request does to the database, for .github/workflows/migrations.yml:
//
//   node mise-tasks/check-migrations.ts <base>
//
// Fails if it changes a migration that may have run, or adds one that older code
// can't work beside (src/db/additive.ts). Otherwise prints how many it adds.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { breakingStatements } from '../src/db/additive.ts'

const [base] = process.argv.slice(2)

if (!base) throw new Error('Say which commit to compare with.')

const root = resolve(import.meta.dirname, '../../..')

const changes = execFileSync(
	'git',
	[
		'diff',
		'--name-status',
		'--no-renames',
		`${base}...HEAD`,
		'--',
		'apps/web/src/db/migrations/*.sql',
	],
	{ cwd: root, encoding: 'utf8' },
)
	.split('\n')
	.filter(Boolean)
	.map((line) => {
		const [status, file = ''] = line.split('\t')

		return { status, file }
	})

const problems = changes.flatMap(({ status, file }) =>
	status === 'A'
		? breakingStatements(readFileSync(resolve(root, file), 'utf8')).map(
				(statement) =>
					`${file}: could break the site still on older code: ${statement}`,
			)
		: [`${file}: may have run already, so add a new migration instead`],
)

if (problems.length) {
	console.error(problems.join('\n'))
	process.exitCode = 1
} else {
	console.log(changes.length)
}
