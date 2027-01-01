import {
	bucket,
	defineRailway,
	github,
	postgres,
	project,
	service,
} from 'railway/iac'

// The whole Railway project. A deploy never reads this file: a change takes
// effect once `railway config apply` has run for production and for staging.
// Leaving a resource out deletes it, so read each plan first.
//
// Railway copies staging into every PR environment it creates, so previews get
// their build, migrations and fixture from staging's settings.
export default defineRailway((ctx) => {
	const production = ctx.isEnvironment('production')

	if (!production && !ctx.isEnvironment('staging')) {
		throw new Error(
			`Apply to production or staging, not ${ctx.environment}: PR environments copy staging.`,
		)
	}

	const db = postgres('Postgres', {
		region: 'us-west2',
		volume: {
			region: 'us-west2',
			sizeMB: 5000,
			allowOnlineResize: true,
			alerts: { usage: { '80': {}, '95': {}, '100': {} } },
		},
	})

	db.deploy = { multiRegionConfig: { 'us-west2': { numReplicas: 1 } } }
	db.networking = { privateNetworkEndpoint: 'postgres' }

	const images = bucket('s3', { region: 'sjc' })

	// The real site and the beta site build and run alike, and differ in the
	// branch they follow and the login they use.
	const site = {
		build: {
			builder: 'RAILPACK',
			buildEnvironment: 'V3',
			// Resolve the env from OpenBao once, then prune devDependencies so the
			// runtime image carries only production packages. Nitro already bundles
			// the server into .output.
			// The frozen env is baked into the image for one tier, so keep Skipped
			// Builds off for these services: it would reuse a preview image in
			// production. Each _VARLOCK_ENV_KEY differs, so a reused image fails to
			// start instead of serving preview secrets.
			buildCommand:
				'cd apps/web && vp run build && pnpm exec varlock freeze && cd ../.. && pnpm prune --prod --ignore-scripts',
		},
		healthcheck: '/api/health',
		healthcheckTimeout: 300,
		replicas: { 'us-west2': 1 },
		deploy: {
			runtime: 'V2',
			useLegacyStacker: false,
			restartPolicyType: 'ALWAYS',
			...(production
				? {
						limitOverride: {
							containers: { cpu: 2, memoryBytes: 4_000_000_000 },
						},
					}
				: { sleepApplication: true }),
		},
	} as const

	// vite-plus is a devDependency and is pruned, so run scripts through pnpm.
	// `vp run` would load the Vite config and resolve the env live again, so
	// these use the frozen env: restarts, crashes and rollbacks never contact
	// OpenBao.
	const start =
		'pnpm exec varlock run --frozen -- node --import ./.output/server/instrument.server.mjs .output/server/index.mjs'

	const web = service('cocochef', {
		...site,
		source: github('aria-amini/cocochef', {
			// Releases move `production` (AGENTS.md, "Releases"). Staging only
			// exists to be copied, so it follows a branch nobody pushes.
			branch: production ? 'production' : 'staging-template',
			checkSuites: false,
		}),
		// Previews then get the recipe fixture when their database has no shared
		// recipes; production skips it (apps/web/mise-tasks/fixture.ts checks
		// APP_ENV).
		preDeploy:
			"cd apps/web && pnpm exec varlock run --frozen -- sh -c 'node mise-tasks/migrate.ts && node mise-tasks/fixture.ts'",
		start: `cd apps/web && ${start}`,
		domains: production ? ['cocochef.ariaamini.com'] : [],
		networking: { privateNetworkEndpoint: 'dutch-oven' },
	})

	// It sits beside the real site because only services of one environment
	// reach its database. The name tells the app which of the two it is
	// (apps/web/.env.schema).
	const beta = service('cocochef-beta', {
		...site,
		source: github('aria-amini/cocochef', {
			branch: 'main',
			// Its deploy migrates the real site's database, so CI goes first.
			checkSuites: true,
		}),
		// The site's own login can't change tables, so this step alone uses the
		// one that can, and the running app starts without it.
		preDeploy:
			'cd apps/web && DATABASE_URL="$MIGRATION_DATABASE_URL" node mise-tasks/migrate.ts',
		// `config apply` can't register an address. Once `railway domain` has
		// added cocochef.beta.ariaamini.com, name it here, or the next plan
		// removes it.
		start: `cd apps/web && exec env -u MIGRATION_DATABASE_URL ${start}`,
	})

	return project('cocochef', {
		// Variables stay in Railway: aria-amini/infra sets the OpenBao login, and
		// _VARLOCK_ENV_KEY differs per environment.
		variables: { managed: false },
		resources: production ? [db, images, web, beta] : [db, images, web],
	})
})
