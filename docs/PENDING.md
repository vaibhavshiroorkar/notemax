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

## Sync repair (started 2026-12-11)

The PC synced into a trashed Notemax folder, and the phone set up a second
key and file set in the new account's folder. Verified from the PC's stored
settings and Drive metadata.

- **User:** on the PC, turn sync off, then on with the phone's passphrase.
- **Then:** check the PC's saved folder and page tree match the phone export
  in `Desktop\Notemax\Personal`.
- **Then, user:** trash the 9:53 `system`, `workspaces` and
  `notemax-key.json` in Drive (my Drive connector has no rights on them).
- **Decide:** what "smarter syncing" should cover beyond the folder check.
  Ideas: show in Settings which folder and account sync uses and when each
  other device last synced; warn when a second key file appears in the
  folder; when turning sync on finds files it cannot read, say so instead of
  starting a new key.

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

- Home: redesign the workspace part for phone and desktop, with a menu per
  workspace (rename, color, move up or down, lock, delete). Ordering works
  only by drag today, which does nothing on touch.
- Sign-in: ask before merging this device's notes into the cloud copy. Cloud
  is the default; a second choice adds notes from a folder of Markdown files.
- Android background sync: a WorkManager job (every 15 minutes at best, Android decides) that wakes the app and runs the sync engine, so a closed phone app stays current. The engine is TypeScript, so the job must start a hidden web view or the engine must be ported. Battery cost. Do only if the 30-second grace after leaving (Unreleased) is not enough.
- Show the exact time a checklist line was completed.
- Version review: show which device made each change.

- Android themed (monochrome) icon for Android 13+ themed icons.
- On a phone, Back closes the open sidebar or menu before leaving the page.
