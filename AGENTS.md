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

Paths below that aren't in the root are in `apps/web`. Run `vp check` and the
scripts in the root `package.json` from the root, and other `vp` commands, such
as `vp test run`, from `apps/web`.

## Environment

Varlock resolves the env from `.env.schema`, whose comments say where each
secret comes from: OpenBao, set up by
[aria-amini/infra](https://github.com/aria-amini/infra). Deploys freeze the
resolved env at build time; `.railway/railway.ts` says how, and why Railway's
Skipped Builds stays off. Railway's PR previews run the real build, so CI
doesn't build. Tests and CI never load the development env.

`.railway/railway.ts` declares the whole Railway project, but deploys don't read
it. After changing it, run `railway config plan --environment <name>` and then
`railway config apply` with the same flag, for each environment it names. Never
apply a plan that deletes something you meant to keep.

Some recipe sites refuse datacenter addresses, so link imports fall back to a
relay on a home connection (`src/lib/import/relay.ts`; `pitchfork.toml` says how
to run it). Never route `recipes:seed` through it.

## Local development

In a new T3 Code worktree, T3 runs `mise run bootstrap` itself, in a terminal
beside the agent. Each worktree gets its own ports, database and URL (`BASE_URL`
in `.env.workspace.local`). Wait until that URL answers before installing
packages or running checks. Don't start a second bootstrap while one runs, but
rerun it if it failed. Settling the thread stops its dev server and containers
but keeps their data; bootstrap starts them again.

Rerun `mise run bootstrap` after a checkout moves, to repair its proxy URL.
Never run `pitchfork proxy setup`: it would take port 443 from the Caddy TLS
edge. `pitchfork logs dev` shows the dev server's output.

A new database starts with the whole recipe catalogue when the machine has a
snapshot of it, and with 50 fixture recipes when not (`src/db/snapshot.ts`).
From `apps/web`, `vp run recipes:snapshot save` refreshes the snapshot from this
worktree's database, after seeding or tagging recipes, and `load` adds what an
older worktree is missing. Tests, CI and previews never use it.

On the home server a new database also gets Aria's own account and photos, as of
last night's backup (`src/db/account.ts`), so signing in with Google there opens
their real kitchen. `vp run account:load` adds it to an older worktree or
refreshes it, undoing what was done to that account there. It is real private
data: never put it in a test, screenshot, commit or PR. Tests, CI and previews
never load it.

Use pnpm through Vite+ (`vp i`, `vp run <script>`). Add packages to `apps/web`,
and to `packages/shared` too when shared code imports them, as devDependencies:
Nitro bundles the app into `.output`, and Railway prunes devDependencies after
the build. `dependencies` holds only what runs outside the bundle.

Pushes run `vp check` through `.vite-hooks/pre-push`; no hook runs tests. `vp i`
installs the hook only when it installs packages, so in a worktree that already
had them, run `vp config`, or git skips the hook silently.

## Releases

`main` is the beta site and `production` is the real one. Beta is a Railway
environment of its own, with a copy of the real site's data that
`vp run beta:refresh` replaces with the latest backup, adding the photos it
lacks, so nothing done there lasts or reaches the real site. It holds every
cook's private data, though not their passwords, so treat it like the real one.

- A pull request to `main` doesn't need CodeRabbit, and doesn't wait for CI or
  E2E. `vp run verify` takes CI's place: it runs CI's jobs on this machine, and
  has to pass on the commit being merged.
- CI and the beta deploy then run on `main`. Look at the last of each that
  finished before merging, and if one is red, merge nothing but its fix. Nothing
  before the merge builds the site unless you wait for the preview, so do wait
  when a change could break the build, and for CI when it changes `verify` or
  CI.
- A release, which is a pull request to `production`, still needs green CI and
  E2E, not `verify`.
- CodeRabbit skips a release of more than 100 files, and review fixes add some.
  `git fetch origin && git diff --name-only origin/production origin/main | wc -l`
  counts what the next one holds. Past about 80, suggest to Aria cutting it now.
  Split a pull request too big for one release.
- To cut a release, freeze `main` as one commit on top of `production`, then
  open a pull request from it to `production` that lists what's new, and ask
  CodeRabbit to review it. Work merged later waits for the next release. A
  scheduled task does this daily; otherwise, only when Aria asks.

  ```sh
  git fetch origin
  git push origin "$(git commit-tree 'origin/main^{tree}' -p origin/production -m 'Release <date>'):refs/heads/release/<date>"
  ```

- CodeRabbit is advisory on a release: ask for one review, and a second only as
  the `ship` skill allows. Fix the critical and major bugs it's right about
  before shipping, on `main` first, then `git cherry-pick -x` them onto the
  release branch. The rest go in the next release. List every finding still open
  at the top of the pull request, as nothing else stops a release that has one.
- Squash-merge it only when Aria says to, CI and E2E are green, and its newest
  work has been deployed on beta for a few hours. Point out anything in it that
  touches sign-in, migrations or private data, so they can look at that first.
  Never commit to `production` any other way: the next release would undo it. To
  take a release back, revert its commit there and on `main`.

Each night the home server copies production's database to `~/backups/cocochef`
and checks that the copy restores (`mise-tasks/backup.sh`; the timer is in
Aria's dotfiles). The copies hold every cook's private data and the key opens
production, so use them only for this, `vp run beta:refresh`, and the copy of
Aria's own account that the backup saves for development. That copy must never
hold anything of another cook's.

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

Test regressions and meaningful behavior changes; skip trivial edits.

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
