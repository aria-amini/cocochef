import type { IncomingMessage, ServerResponse } from 'node:http'

import { defineToolkit } from '@aamini/config/tanstack'
import { sentryTanstackStart } from '@sentry/tanstackstart-react/vite'
// Loading the Varlock plugin resolves the env into process.env, so the
// SENTRY_AUTH_TOKEN read below sees deployed secrets.
import '@varlock/vite-integration'
import type { Plugin } from 'vite-plus'
import { playwright } from 'vite-plus/test/browser-playwright'

// In dev, Nitro takes any request a browser marks as an image load for a
// static file unless Nitro itself owns the route, so /api/img (a Start route)
// answers 404 and recipe photos never show. Its API routes are never static
// files: say so before Nitro looks. It goes at the very front of the
// middleware stack, not in plugin order: after Vite restarts itself on a
// change, Nitro's own middleware can land ahead of a plugin's. Builds don't
// use this middleware.
const apiRoutesAreNotAssets: Plugin = {
	name: 'cocochef:api-routes-are-not-assets',
	apply: 'serve',
	configureServer(server) {
		server.middlewares.stack.unshift({
			route: '',
			handle: (
				req: IncomingMessage,
				_res: ServerResponse,
				next: () => void,
			) => {
				if (req.url?.startsWith('/api/'))
					req.headers['sec-fetch-dest'] = 'empty'
				next()
			},
		})
	},
}

// Each Phosphor icon brings six weights of itself. The app draws none thin or
// light, and the two are a third of the icons' size.
const withoutUnusedIconWeights: Plugin = {
	name: 'cocochef:without-unused-icon-weights',
	apply: 'build',
	transform: {
		filter: { id: /@phosphor-icons\/react\/dist\/defs\// },
		handler: (code) => ({
			code: code.replace(
				/^  \[\n    "(?:light|thin)",\n[\s\S]*?\n  \],?\n/gm,
				'',
			),
			map: null,
		}),
	},
}

export default defineToolkit({
	root: import.meta.dirname,
	tests: {
		unit: {
			// The shared package has no config of its own: its tests run here.
			include: [
				'src/**/*.unit.test.ts',
				'../../packages/shared/src/**/*.unit.test.ts',
			],
		},
		browser: {
			// Spies on globals like fetch would otherwise leak into later tests.
			restoreMocks: true,
			browser: {
				// The app skips its entrance animations under reduced motion, so
				// captures never catch a page mid-fade. This repeats the toolkit's
				// launch options because the provider is replaced whole.
				provider: playwright({
					contextOptions: { reducedMotion: 'reduce' },
					launchOptions: {
						channel: 'chromium',
						args: ['--disable-lcd-text', '--headless=new'],
					},
					actionTimeout: 3_000,
				}),
			},
		},
		server: {
			include: ['src/**/*.{server,db}.test.ts', 'src/**/db.test.ts'],
			testTimeout: 10_000,
			globalSetup: ['./tests/support/db.global-setup.ts'],
		},
	},
	config: {
		// Found only once a test loads them, these reload the page under it.
		optimizeDeps: { include: ['framer-motion/m', 'zod/mini'] },
		test: {
			// Outside a terminal (CI, an agent's command view) a reporter that
			// redraws in place prints each redraw again, so each test gets one
			// line there instead, as it finishes.
			reporters: process.stdout.isTTY
				? ['default']
				: [['verbose', { summary: false }]],
			// Browser tests run with reduced motion on purpose, and Framer Motion
			// says so once per page; nothing to act on.
			onConsoleLog: (log: string) =>
				!log.includes('You have Reduced Motion enabled on your device'),
			// A capture of a whole page can take over the second it gets by
			// default while a machine is busy, and failed with nothing different.
			expect: { poll: { timeout: 5_000 } },
		},
		plugins: [
			apiRoutesAreNotAssets,
			withoutUnusedIconWeights,
			sentryTanstackStart({
				org: 'aamini-stack',
				project: 'dutch-oven',
				authToken: process.env.SENTRY_AUTH_TOKEN ?? '',
				telemetry: Boolean(process.env.SENTRY_AUTH_TOKEN),
				silent: !process.env.CI,
				// No tunnelRoute: its generated route reached the client bundle
				// with all of Sentry. The tunnel is src/routes/api/oven.ts.
				sourcemaps: {
					// The default `./**/*.map` skips dot directories, so it never
					// matched the public maps under .output.
					filesToDeleteAfterUpload: ['.output/public/**/*.map'],
				},
			}),
		],
	},
})
