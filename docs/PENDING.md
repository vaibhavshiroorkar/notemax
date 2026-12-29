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

The PC synced into a deleted Notemax folder. On 2026-12-18 the PC turned
sync off and on with the phone's passphrase; both devices now write into the
same folder (verified in Drive: `desktop-6zpvl21d` and `phone-3w8fg1pw`
files under one `notemax-key.json`). The 9:53 leftovers no longer show in
Drive, trashed or not (checked 2026-12-19 with the Drive connector).

- **User:** check the PC's page tree matches the phone's.
- **Decide:** what "smarter syncing" should cover beyond the folder check.
  Ideas: show in Settings which folder and account sync uses and when each
  other device last synced; warn when a second key file appears in the
  folder; when turning sync on finds files it cannot read, say so instead of
  starting a new key.

## Home page and Help wording (found 2026-12-28, by trying each step)

Home page (`apps/app/index.html`):

- "Startup and typing are tested with 5,000 notes": the tests cover listing
  5,000 notes and one note with 5,000 edits. The README words it better.
- "Share a whole workspace by email or link, as viewer, editor or admin": a
  link gives view or edit only. Admin needs an email invitation.
- "Your notes stay on the device ... until you turn on sync": sharing a page
  or workspace, or posting, sends it out too.
- "voice typing": Chrome and Edge only (`features/voice/voice.ts`).

In the app:

- Settings, Help says backlinks and Versions are in the right sidebar. Both
  boxes are off until turned on under Sections. It also says Settings,
  Downloads saves a page or everything; that section only sets the format.
- Get the app says the Android app "Gets each new version on its own". It
  says when one is out, and the person installs it (`updates.ts`).
- Add subtopic at the end of a chapter keeps the focus on the button. Typing
  a title is lost, and each Space or Enter adds another empty subtopic.

## Open

- **TeaVM upstream.** teavm.org now serves a different `compiler.wasm` than the
  one in `vendor/teavm/`. Decide whether to test and take the new build. See
  the steps at the top of `scripts/copy-runtimes.mjs`.

## Gaps (found 2026-12-08)

- **A device that never syncs again leaves its files of a deleted workspace in
  Drive.** Each device removes only its own files, so a lost or retired one's
  stay, sealed. Fix: another device removes them after some time.
- **Deleting a big shared workspace may take your files off the shared copy.**
  Read in the code 2026-12-29, not tried: `deleteWorkspace` in
  `features/workspaces/list.ts` erases pages before the workspace leaves the
  list. If that takes over 600 ms, `features/spaces/runtime.ts` is still
  running and removes this device's files from the server. Fix: take it off
  the list first.
- **Tests for the rest of the app's risky code:** `features/lock/lock.ts`
  (106 lines), the signing path in `features/share/room.ts` (123 lines), and
  `features/sync/runtime.ts` (623 lines, needs Drive and storage faked).
  `apps/app/test/` runs on happy-dom. Lock and room are small; runtime is
  the larger job and would cover the folder-follow path fixed 2026-12-18.
- **Supabase functions have no tests.** 18 `space_*` functions in
  `supabase/migrations/20261109000000_shared_workspaces.sql` check roles
  through `space_role` and `space_need`; nothing runs them. Docker is
  installed, the Supabase CLI is not. Fix: install the CLI, `supabase start`,
  and a pgTAP file per role (owner, editor, viewer, link holder, stranger)
  that each call is allowed or refused. Medium.
- **Decide:** say plainly in the app that shared workspaces are readable by
  the server, since their key sits beside the files (`spaces.key`). The
  wording to change is in `features/spaces/ShareWorkspaceDialog.tsx` line 67
  ("kept on the Notemax server, encrypted"). Or move the key into the invite
  link, as shared pages do: a bigger change, since invites by email and the
  offline copy both rely on the server handing out the key. See
  `docs/SECURITY.md`.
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
