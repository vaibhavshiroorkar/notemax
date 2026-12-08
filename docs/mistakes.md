# Mistakes

What went wrong, how it was caught, what it cost, and the fix. Add an entry
when a bug reaches a release or costs real time, so it does not happen twice.
Newest first. Where a field is not on record, it says unknown.

## A release built without its Supabase settings (0.123.0, 2026-11-27)

- **What went wrong:** 0.123.0 was built from a fresh clone with no
  `apps/app/.env`. The build passed, but every platform hid sign-in and sync.
- **How it was caught:** after the release, by using it. Details unknown.
- **Cost:** one release on Windows, Android and the website with no sign-in
  or sync, until 0.123.1 the same day.
- **Fix:** `scripts/check-env.mjs` stops every release step when the Supabase
  address or publishable key is missing or malformed (commit `683eb45`).
- **Lesson:** a build that passes with a feature silently off is not a passing
  build. Check required settings before building, not after.

## CI failing at random on a downloaded runtime (2026-11-27)

- **What went wrong:** the build downloaded TeaVM's `compiler.wasm` from
  teavm.org and checked it against a pinned hash. teavm.org replaces its files
  in place, so the hash stopped matching.
- **How it was caught:** CI failed at random.
- **Cost:** failed CI runs and time spent on them. Exact count unknown.
- **Fix:** the tested files live in `vendor/teavm/` in git, and
  `scripts/copy-runtimes.mjs` checks and copies them (commit `672b669`).
- **Lesson:** do not download build inputs from a site that does not version
  its files. Vendor them.

## A blank page on the new domain after an update (0.121.0, 2026-11-16)

- **What went wrong:** Cloudflare answered a missing address with the app's
  own page. On notemax.shiroorkar.com a cache kept that page in place of one of
  the app's files, so the app could not start.
- **How it was caught:** some visitors saw a blank page right after an update.
  How it was reported is unknown.
- **Cost:** the app failed to open for some visitors until 0.121.0.
- **Fix:** a missing address now gets a real 404 page (commit `8179425`).
- **Lesson:** a single-page app must not answer every address with its page
  when a cache sits in front of it.

## The build failed in a folder with a space in its name (0.123.0)

- **What went wrong:** `vite.config.ts` used `URL.pathname`, which keeps `%20`
  for a space, so `pnpm build` could not find `index.html` under a folder like
  `My Projects`.
- **How it was caught:** assumed on the maintainer's machine, which keeps the repo under `My Projects`.
- **Cost:** unknown.
- **Fix:** the config uses `fileURLToPath` instead.
- **Lesson:** turn file URLs into paths with `fileURLToPath`, never
  `.pathname`.

## Pages could be lost or trashed during sync (0.103.0, 2026-10-30)

- **What went wrong:** several paths could lose pages. Turning on sync could
  clear other workspaces. A device that kept no pages could start empty and
  write over its Drive files. Old pages could leave the trash before a restore
  on another device arrived. Some save errors were silent.
- **How it was caught:** a review of how Notemax saves and syncs.
- **Cost:** unknown. No loss of user data is on record.
- **Fix:** the 0.103.0 changes listed in [CHANGELOG.md](../CHANGELOG.md).
- **Lesson:** review save and sync paths for data loss on purpose. Normal
  feature work does not find these bugs.
