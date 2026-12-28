import { defineToolkit } from '@aamini/config/tanstack'

// Class strings live in className, cn() and cva().
const classStrings =
	':matches(JSXAttribute[name.name="className"], CallExpression[callee.name=/^(cn|cva)$/])'

const designClassRules = [
	{
		selector: `${classStrings} Literal[value=/(^|[\\s:])(uppercase|capitalize)(\\s|$)/]`,
		message: 'All UI copy is lowercase: no uppercase or capitalize.',
	},
	{
		selector: `${classStrings} Literal[value=/(^|[\\s:])bg-(linear|radial|conic|gradient)/]`,
		message: 'No gradients: ingredient colors are flat tints.',
	},
]

// Formatting and linting for the whole repo. The website's own config
// (apps/web/vite.config.ts) builds and tests it.
export default defineToolkit({
	root: import.meta.dirname,
	plugins: {
		tanstackStart: false,
		devtools: false,
		nitro: false,
		tailwindcss: false,
		react: false,
		reactCompiler: false,
		varlock: false,
	},
	tests: { unit: false, server: false, browser: false },
	config: {
		fmt: {
			ignorePatterns: (preset) => [
				...preset,
				'apps/web/src/db/migrations/**',
				// Metro writes this one in its own style.
				'apps/mobile/uniwind-types.d.ts',
			],
		},
		lint: {
			// The phone app has no DOM, Tailwind or shadcn, which most of these
			// rules are about. Its own `check` type-checks it.
			ignorePatterns: (preset) => [...preset, 'apps/mobile/**'],
			rules: {
				// The theme declares leading-poster in @theme inline, but the rule
				// cannot resolve values declared that way, so it is allow-listed by
				// name.
				'shadcn/no-unknown-classes': ['error', { allow: ['leading-poster'] }],
				// The look's class-level rules. The theme in apps/web/src/styles.css
				// allowlists shadows and tracking; these cover what a theme cannot
				// remove. Appended to the toolkit's own className rule.
				'eslint-js/no-restricted-syntax': (current) =>
					Array.isArray(current) ? [...current, ...designClassRules] : current,
			},
			overrides: [
				{
					// The toolkit names these by their path in a one-app repo.
					files: ['apps/web/src/components/ui/**'],
					rules: {
						'shadcn/require-static-classes': 'off',
						'shadcn/no-restyle': 'off',
						'shadcn/no-arbitrary-values': 'off',
					},
				},
				{
					files: ['apps/web/scripts/**', 'apps/web/mise-tasks/**'],
					rules: { 'no-console': 'off' },
				},
			],
		},
	},
})
