# cocochef

Full-stack TanStack Start app: React 19, Vite+, Drizzle, Postgres, Better Auth,
Tailwind v4, shadcn, Varlock. Docker Compose runs Postgres and MinIO. Errors go
to Sentry.

- `apps/web`: the website and the server behind both apps, with its database
  schema, scripts and tests.
- `apps/mobile`: the iPhone app.
- `packages/shared`: what both apps use: rules, hooks, types and theme tokens.
  Import it as `@cocochef/shared/<path>`.
- The root holds what belongs to the machine and the repo: Docker, bootstrap,
  daemons, linting and the deploy.

Paths below without a folder are in `apps/web`. Run `vp check` and the scripts
in the root `package.json` from the root, and other `vp` commands, such as
`vp test run`, from `apps/web`.

## Environment

Varlock resolves the env from `.env.schema`, whose comments say where each
secret comes from: OpenBao, set up by
[aria-amini/infra](https://github.com/aria-amini/infra). Deploys freeze the
resolved env at build time; `.railway/railway.ts` says how, and why Railway's
Skipped Builds stays off. Railway's PR previews run the real build, so CI
doesn't build. Tests and CI never load the development env.

`.railway/railway.ts` declares the whole Railway project, but deploys don't read
it. After changing it, run `railway config plan --environment <name>` and then
`railway config apply` with the same flag, for `staging` and `production`. Never
apply a plan that deletes something you meant to keep. New PR environments copy
staging, so one that is already open keeps its old settings. CLI 5.62.1 is too
old for that flag; 5.91.2 works.

Some recipe sites refuse datacenter addresses, so link imports fall back to a
relay on a home connection (`src/lib/import/relay.ts`, reached through
`IMPORT_RELAY_URL` and `IMPORT_RELAY_TOKEN`). `pitchfork start relay` runs it
from one checkout, and
`tailscale funnel --bg --https=10000 http://127.0.0.1:8790` exposes it. Never
route `recipes:seed` through it.

## Local development

Rerun `mise run bootstrap` after a checkout moves, to repair its proxy URL.
Never run `pitchfork proxy setup`: it would take port 443 from the Caddy TLS
edge. `pitchfork logs dev` shows the dev server's output.

A new database starts with the whole recipe catalogue when the machine has a
snapshot of it, and with 50 fixture recipes when not (`src/db/snapshot.ts`).
From `apps/web`, `vp run recipes:snapshot save` refreshes the snapshot from this
worktree's database, after seeding or tagging recipes, and `load` adds what an
older worktree is missing. Tests, CI and previews never use it.

Use pnpm through Vite+ (`vp i`, `vp run <script>`). Add packages to `apps/web`,
and to `packages/shared` too when shared code imports them, as devDependencies:
Nitro bundles the app into `.output`, and Railway prunes devDependencies after
the build. `dependencies` holds only what runs outside the bundle: Varlock,
`drizzle-orm` and `pg` for migrations, and `sharp`.

Pushes run `vp check` through `.vite-hooks/pre-push`; no hook runs tests. `vp i`
installs the hook only when it installs packages, so in a worktree that already
had them, run `vp config`, or git skips the hook silently.

## Releases

`main` is the beta site, https://cocochef.beta.ariaamini.com, and `production`
is the real one. Both use production's database, so a bug on beta reaches real
kitchens: put a change to how data is saved or deleted through a review before
it merges.

- A pull request merges to `main` on green CI, without CodeRabbit. One with a
  migration needs its approval too, and may only add what the real site can
  ignore (`src/db/additive.ts`). Drop a column once neither site reads it.
- `vp run release:cut` freezes `main` as `release/<date>` and asks CodeRabbit to
  review it against `production`. Later merges wait for the next one.
- Fix what it finds on `main` first, then `git cherry-pick -x` the squashed
  commit onto the release branch. To leave a feature out, `git revert` it there.
- `vp run release:live` puts an approved release on the real site. Never merge a
  release with GitHub's button: a squash would part the two branches. Only run
  it when Aria says to.

The beta site's login can't change tables (`scripts/beta-login.sql`). Its deploy
migrates with production's own login, which the running app never gets.

Each night the home server copies production's database to `~/backups/cocochef`
and checks that the copy restores (`mise-tasks/backup.sh`; the timer is in
Aria's dotfiles). The copies hold every cook's private data and the key opens
production, so never use either for other work.

## Phone app

`apps/mobile` is an Expo app for iOS, run in Expo Go, whose App Store version
sets the SDK it must stay on. It has its own lockfile, so deploys never install
React Native; use `corepack pnpm` there, not `vp`. It bundles `packages/shared`,
so nothing there may need a server or the DOM.

It is a second client, not a second app: `packages/shared` holds the rules and
the hooks that read and change things, and each client only draws. When a screen
needs logic the website has in a component, move it into `packages/shared` and
use it from both. A change to a feature changes both clients in the same PR.

Shared code calls the website's server functions through
`@/lib/<module>/server`. That and the few other `@/` imports are all it may take
from the website. On the phone, `apps/mobile/metro.config.js` swaps those
modules, and the few others only a browser has, for stand-ins that call
`/api/v1/<module>/<function>` with the cook's token. A function the phone calls
must be named in `src/lib/phone/api.server.ts`; helpers that take a user's id on
trust never are. An installed app can be older than the server, so keep
functions it calls working with the input they took before.

Colors and radii are `packages/shared/src/theme.css` for both. The app calls
production unless `apps/mobile/.env.local` sets `EXPO_PUBLIC_API_URL`.
`pitchfork start phone` serves it to a phone on the tailnet.

## Tests

Use the smallest scope that covers the behavior. Test regressions and meaningful
behavior changes; skip trivial edits.

- **Unit** (`*.unit.test.ts`): pure logic.
- **Server** (`*.server.test.ts`, `*.db.test.ts`): server logic and the
  database.
- **Browser** (`*.test.tsx`): components and screenshots in real Chromium, on
  desktop and mobile. Screenshot assertions go here, not in E2E.
- **E2E** (`e2e/`, `vp run e2e`): smoke checks against a running app.

Browser tests need full Chromium:
`vp exec playwright install chromium --no-shell`. `vp run test:ui` can write
snapshots and baselines but not run commands.

## Performance

`vp run bench` measures the app on an emulated phone on 4G. Use it to show that
a performance change helps, as `scripts/bench.ts` describes. Nothing runs it in
CI, so fix it when the app's tabs or pages move under it.

## Design

shadcn is the single source of truth: build UI from `src/components/ui` and the
theme tokens in `src/styles.css`. Never restyle a component at the call site;
layout classes (width, margin, alignment) are fine. When a second place needs a
new look, add a variant named for what it means. Lint enforces the mechanical
rules. `DESIGN.md` says what the app should feel like; read it before designing
a screen.
