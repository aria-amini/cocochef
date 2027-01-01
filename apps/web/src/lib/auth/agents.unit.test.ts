import { execFileSync } from 'node:child_process'

import { expect, test } from 'vite-plus/test'

// The address a build for this Railway environment would go by, from the env
// files themselves. Beta once took the real site's, and no agent could sign in.
const addressOf = (environment: string, domain: string) =>
	execFileSync('node_modules/.bin/varlock', ['printenv', 'BETTER_AUTH_URL'], {
		encoding: 'utf8',
		env: {
			...process.env,
			RAILWAY_ENVIRONMENT_NAME: environment,
			RAILWAY_PUBLIC_DOMAIN: domain,
		},
	}).trim()

test.for([
	['production', 'cocochef.ariaamini.com'],
	['beta', 'cocochef.beta.ariaamini.com'],
	['cocochef-pr-1', 'cocochef-cocochef-pr-1.up.railway.app'],
] as const)('%s goes by its own address', ([environment, domain]) => {
	expect(addressOf(environment, domain)).toBe(`https://${domain}`)
})
