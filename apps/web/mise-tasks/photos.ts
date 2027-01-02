// Copies uploaded photos out of production's bucket, for mise-tasks/backup.sh
// and mise-tasks/beta-refresh.sh, which pass their `railway ssh` options along:
//
//   node mise-tasks/photos.ts account   the admin's own, to this machine
//   node mise-tasks/photos.ts beta      the same to beta's bucket, which then
//                                       holds no one else's
//
// Production's bucket is only ever a source, which copyMissing can't write to.
import { execFileSync } from 'node:child_process'

import { accountPhotos } from '../src/db/account.ts'
import { bucket, copyMissing, folder } from '../src/db/photos.ts'

const [action, ...ssh] = process.argv.slice(2)

// The site's own storage settings, read from the running site. Kept in memory,
// and never printed.
function settings(environment: 'production' | 'beta') {
	const answer = execFileSync(
		'railway',
		[
			'ssh',
			...ssh,
			'--project=951d41c1-6b81-4792-af4a-024217a42d63',
			`--environment=${environment}`,
			'--service=cocochef',
			'--',
			'node -p "JSON.stringify(Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(AWS_|ADMIN_USER_ID|RAILWAY_ENVIRONMENT_NAME)/.test(name))))"',
		],
		{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
	)

	const env: Record<string, string | undefined> = JSON.parse(answer)

	if (env.RAILWAY_ENVIRONMENT_NAME !== environment)
		throw new Error(`This is not ${environment}.`)

	return env
}

const production = settings('production')

const admin = production.ADMIN_USER_ID

if (!admin) throw new Error('Production names no admin.')

const mine = (key: string) =>
	key.startsWith(`recipes/${admin}-`) || key.startsWith(`avatars/${admin}-`)

if (action === 'account') {
	const copied = await copyMissing(
		bucket(production),
		folder(accountPhotos),
		mine,
	)

	console.log(`Saved ${copied} new photos of the admin's.`)
} else if (action === 'beta') {
	const beta = settings('beta')

	if (beta.AWS_S3_BUCKET_NAME === production.AWS_S3_BUCKET_NAME)
		throw new Error("Beta's bucket is production's.")

	const storage = bucket(beta)
	const copied = await copyMissing(bucket(production), storage, mine)
	const others = (await storage.list()).filter((key) => !mine(key))

	for (const key of others) await storage.remove(key)

	console.log(
		`Copied ${copied} of the admin's photos to beta, and removed ${others.length} that weren't.`,
	)
} else {
	throw new Error('Say `account` or `beta`.')
}
