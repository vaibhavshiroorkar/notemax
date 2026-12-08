# Pending work

Open tasks, decisions and follow-ups. When one is done, move it to the
Unreleased section of [CHANGELOG.md](../CHANGELOG.md) in the same commit.

## Waiting on the user

- Update every installed app to 0.123.1: the Windows app (it offers the update
  on start) and the Android app (it shows a notice, or install the APK from the
  site). Reload any open browser tab. Until then a device on 0.122.0 or older
  stops seeing new edits.
- Sign in on one updated device and let it sync once. That moves the Drive
  files into the new folders. Then check the Notemax folder in Drive has
  `workspaces/<id>/pages|history|assets` and `system`.

## Open

- **TeaVM upstream.** teavm.org now serves a different `compiler.wasm` than the
  one in `vendor/teavm/`. Decide whether to test and take the new build. See
  the steps at the top of `scripts/copy-runtimes.mjs`.

## Gaps (found 2026-12-08)

Security first, then tests, then tooling and docs.

- **Content Security Policy for the Tauri apps.** `tauri.conf.json` sets
  `"csp": null`. The app shows other people's content (community posts,
  shared pages, pasted HTML), so one missed injection could reach the SQL and
  file-system permissions. Set a strict CSP and check that the editor,
  Excalidraw, the code runtimes and Supabase still work.
- **`docs/SECURITY.md`.** The project runs Supabase, takes outside input
  (shared text, `notemax://` links, community posts) and holds secrets. Record
  what is worth protecting, each risk with its status, and how to report one.
  Include that any Android app can save a note through `notemax://open/share`.
- **Tests for the app's risky code.** `apps/app/src` has no tests. Start with
  `ui/safeHtml.ts`, `features/editor/word-paste.ts`,
  `features/phone/links.ts`, `features/lock/lock.ts`,
  `features/share/room.ts` and `features/sync/runtime.ts`. Needs a vitest
  setup in `apps/app`.
- **README speed claim.** It says typing and switching pages are tested with
  5,000 notes. Only opening a note and reading the list are. Add those tests or
  narrow the claim.
- **CI builds only the web app.** Add a `cargo check` of
  `apps/desktop/src-tauri`, so a broken Rust change fails before a release.
  The Android build may stay manual; say so in `docs/development.md`.
- **Local CI runner and pre-push hook.** Add `scripts/ci_local.sh` running the
  same steps as `.github/workflows/ci.yml`, and a `.githooks/pre-push` that
  calls it (`git config core.hooksPath .githooks`).
- **Linter.** No ESLint, Prettier or Biome config. Decide whether to add one.
- **Rust tests.** `apps/desktop/src-tauri/src` has no `#[test]`. Low priority.
- **`docs/history.md` stops at v0.110.** Bring it up to date or delete it.
- **`docs/decisions.md` has no dates.** Date new entries, and old ones where
  git history shows when they were made.
- **Mistakes log.** Start one (in a `docs/HANDBOOK.md` or its own file), with
  0.123.0 shipping without its Supabase settings as the first entry.
- **CHANGELOG header** says releases are tagged `v0.N.0`, but `v0.123.1`
  exists. Say `vX.Y.Z`.

## Suggestions (not started)

- Android themed (monochrome) icon for Android 13+ themed icons.
- On a phone, Back closes the open sidebar or menu before leaving the page.
