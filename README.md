# cocochef

**[cocochef.ariaamini.com](https://cocochef.ariaamini.com)**

Find a recipe, shop for what you're missing, and cook it. cocochef keeps your
recipes, your pantry and your grocery list together, on the web and on iPhone.

![A recipe being shopped for, its grocery list, and the pantry](.github/screenshots.webp)

- `apps/web`: the website, and the server behind both apps. TanStack Start,
  React, Tailwind, shadcn, Drizzle and Postgres.
- `apps/mobile`: the iPhone app, built with Expo.
- `packages/shared`: the rules and hooks both apps use.

## Run it

You need [mise](https://mise.jdx.dev/getting-started.html),
[Docker](https://www.docker.com/), and a development token for
[OpenBao](https://github.com/aria-amini/infra), which holds the secrets.

```sh
git clone https://github.com/aria-amini/cocochef
cd cocochef
mise run bootstrap
vp run dev
```

`vp check` lints and type-checks, and `vp run test` runs the tests.

[AGENTS.md](AGENTS.md) says how the rest works, from local data to releases.

## Credit

Made by [Aria Amini](https://github.com/aria-amini). Food photos are from
[TheMealDB](https://www.themealdb.com), icons are
[Phosphor](https://phosphoricons.com), and the type is
[Figtree](https://github.com/erikdkennedy/figtree). Recipes belong to the sites
they came from, and each links back to its own.
