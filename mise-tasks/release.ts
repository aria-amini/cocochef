// Moves main's work to the real site in reviewed blocks (AGENTS.md, "Releases"):
//
//   vp run release:cut [commit]   freeze main there and open its pull request
//   vp run release:live           put the open release on the real site
//
// `release:live --dry-run` only says whether it could.
import { execFileSync } from 'node:child_process'

const ciJobs = ['check', 'phone', 'test-db', 'test-visual']

const reviewer = 'coderabbitai[bot]'

function run(file: string, ...args: string[]) {
	return execFileSync(file, args, {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'inherit'],
	}).trim()
}

const git = (...args: string[]) => run('git', ...args)

const lines = (text: string) => text.split('\n').filter(Boolean)

function api<T>(path: string) {
	const pages: T[][] = JSON.parse(
		run('gh', 'api', '--paginate', '--slurp', `repos/{owner}/{repo}/${path}`),
	)

	return pages.flat()
}

type Commit = { sha: string; matched: boolean; message: string }

// The commits nothing on the other branch stands in for.
function unmatched(commits: Commit[], other: Set<string>) {
	return commits.filter(({ matched, message }) => {
		const copied = /\(cherry picked from commit ([0-9a-f]{40})\)/.exec(
			message,
		)?.[1]

		return !matched && !other.has(copied ?? '')
	})
}

// What `from` has that `into` lacks. Git matches a commit copied between them by
// its change, and `git cherry-pick -x` names the one it copied.
function missing(from: string, into: string) {
	const commits = lines(git('cherry', into, from)).map((line): Commit => {
		const [mark, sha = ''] = line.split(' ')

		return {
			sha,
			matched: mark === '-',
			message: git('log', '-1', '--format=%B', sha),
		}
	})

	return unmatched(commits, new Set(lines(git('rev-list', into))))
}

// On a release, a revert is how it goes without one feature, which comes back
// with the next, so only main's reverts count as work.
const isRevert = ({ message }: Commit) => message.startsWith('Revert "')

const missingWork = (from: string, into: string) =>
	missing(from, into).filter((commit) => !isRevert(commit))

const describe = (commits: Commit[]) =>
	commits
		.map(({ sha, message }) => `- ${sha.slice(0, 7)} ${message.split('\n')[0]}`)
		.join('\n')

type Release = { number: number; url: string; headRefName: string }

function openReleases(): Release[] {
	return JSON.parse(
		run(
			'gh',
			'pr',
			'list',
			'--base',
			'production',
			'--state',
			'open',
			'--json',
			'number,url,headRefName',
		),
	)
}

function cut(commit = 'origin/main') {
	const [open] = openReleases()

	if (open) throw new Error(`A release is already open: ${open.url}`)

	const sha = git('rev-parse', '--verify', `${commit}^{commit}`)

	if (git('merge-base', sha, 'origin/main') !== sha)
		throw new Error(`${commit} isn't on main.`)

	const commits = missing(sha, 'origin/production')

	const undone = missing('origin/production', sha).filter(isRevert)

	if (!commits.length && !undone.length)
		return console.log('Everything there is already live.')

	const changes = [
		describe(commits),
		undone.length &&
			`Brings back what the last release left out, by undoing:\n${describe(undone)}`,
	]
		.filter(Boolean)
		.join('\n\n')

	const day = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'America/New_York',
	}).format()

	const taken = new Set(
		lines(git('ls-remote', '--heads', 'origin', 'release/*')).map(
			(line) => line.split('refs/heads/')[1],
		),
	)

	let branch = `release/${day}`

	for (let n = 2; taken.has(branch); n++) branch = `release/${day}-${n}`

	git('push', '--no-verify', 'origin', `${sha}:refs/heads/${branch}`)

	const url = run(
		'gh',
		'pr',
		'create',
		'--base',
		'production',
		'--head',
		branch,
		'--title',
		`Release ${branch.slice('release/'.length)}`,
		'--body',
		`Goes live with \`vp run release:live\`, never the merge button.\n\n${changes}`,
	)

	run('gh', 'pr', 'comment', url, '--body', '@coderabbitai review')
	console.log(`${url}\n${changes}`)
}

function live(dryRun: boolean) {
	const [release, another] = openReleases()

	if (!release) throw new Error('No release is open. Run `release:cut` first.')

	if (another) throw new Error('Two releases are open. Close one first.')

	const head = git('rev-parse', `origin/${release.headRefName}`)

	const problems: string[] = []

	const reviews = api<{
		user: { login: string } | null
		state: string
		commit_id: string
	}>(`pulls/${release.number}/reviews?per_page=100`)

	const verdict = reviews
		.filter(
			({ user, state }) => user?.login === reviewer && state !== 'COMMENTED',
		)
		.at(-1)

	if (verdict?.state !== 'APPROVED' || verdict.commit_id !== head)
		problems.push("CodeRabbit hasn't approved its latest commit.")

	const checks = api<{
		check_runs: { name: string; conclusion: string | null }[]
	}>(`commits/${head}/check-runs?per_page=100`).flatMap(
		({ check_runs }) => check_runs,
	)

	for (const job of ciJobs) {
		const runs = checks.filter(({ name }) => name === job)

		if (!runs.length || runs.some(({ conclusion }) => conclusion !== 'success'))
			problems.push(`CI hasn't passed: ${job}.`)
	}

	const fixes = missingWork(head, 'origin/main')

	if (fixes.length)
		problems.push(
			`The next release would undo these, which aren't on main:\n${describe(fixes)}`,
		)

	const lost = missingWork('origin/production', head)

	if (lost.length)
		problems.push(
			`These are live now, and this release would undo them:\n${describe(lost)}`,
		)

	if (problems.length) throw new Error(problems.join('\n'))

	if (dryRun) return console.log(`${release.url} is ready to go live.`)

	// The lease refuses if production moved since it was read. Forced because a
	// fix copied onto the last release leaves production beside main, not on it.
	const before = git('rev-parse', 'origin/production')

	git(
		'push',
		'--no-verify',
		`--force-with-lease=refs/heads/production:${before}`,
		'origin',
		`${head}:refs/heads/production`,
	)
	console.log(
		`${release.url} is going live. To go back:\n  git push --force-with-lease=production:${head} origin ${before}:refs/heads/production`,
	)
}

// `vp run` passes its own `--` along.
const [action, ...rest] = process.argv.slice(2).filter((arg) => arg !== '--')

try {
	git('fetch', '--quiet', '--prune', 'origin')

	if (action === 'cut') cut(rest[0])
	else if (action === 'live') live(rest.includes('--dry-run'))
	else throw new Error('Say `cut` or `live`.')
} catch (error) {
	console.error(error instanceof Error ? error.message : error)
	process.exitCode = 1
}
