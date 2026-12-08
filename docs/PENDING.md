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

- **Tests for the rest of the app's risky code:** `features/lock/lock.ts`,
  the signing path in `features/share/room.ts`, and
  `features/sync/runtime.ts`. `apps/app/test/` has the setup.
- **Supabase functions have no tests.** Row level security is on for every
  table, but nothing runs the policies or the shared-workspace role checks
  against a database. A Supabase local or pgTAP test would.
- **`google-token` accepts the public anon key.** Anyone can call it (assumed;
  see `docs/SECURITY.md`). Check by calling it with only the anon key. If
  confirmed, check the caller with `supabase.auth.getUser()` in the function.
- **Decide:** say plainly in the app that shared workspaces are readable by
  the server, since their key sits beside the files. Or move the key into the
  invite link, as shared pages do. See `docs/SECURITY.md`.
- **Decide:** add a linter (ESLint or Biome). The strict typecheck covers
  much of it already. A first run would flag many files.
- **Rust tests.** `apps/desktop/src-tauri/src` has no `#[test]`. Low priority.

## Suggestions (not started)

- Android themed (monochrome) icon for Android 13+ themed icons.
- On a phone, Back closes the open sidebar or menu before leaving the page.
