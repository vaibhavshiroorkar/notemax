# Security

What Notemax protects, where it can be attacked, and what stops each attack.
Review this file whenever an input path or a dependency changes.

Each risk is labelled by what backs it: **verified** (checked, with how),
**assumed** (believed, with why and what would check it) or **unknown**.

## Reporting a problem

Open a private advisory on GitHub: the repository's Security tab, then
"Report a vulnerability". Do not open a public issue for a security problem.

## What is worth protecting

- **Private pages.** They live on the device. Sync copies them to the person's
  own Google Drive, sealed with a passphrase. No Notemax server holds them.
- **Shared pages.** Live edits pass through Supabase Realtime, sealed with a
  key that only the link holds. The server never has the key.
- **Shared workspaces.** A copy is kept on Supabase (`space_files`), so it
  opens while its owner is offline. Files over 6 MB stay on the devices.
- **Google access.** A refresh token for the `drive.file` scope, kept on the
  device.
- **The Google client secret.** It lives only in the `google-token` Supabase
  function's secrets.
- **The release signing keys** for the desktop updater and the Android app.
  They are kept outside the repo.

## Inputs that come from outside

| Input | Who controls it | Where it is handled |
| --- | --- | --- |
| Community posts, comments, chat | Any signed-in user | `apps/app/src/ui/safeHtml.ts` |
| Shared pages and workspaces | Anyone with an edit link or editor role | `apps/app/src/features/share/` |
| Pasted HTML (Word, Google Docs, web) | Whatever the person copied | `apps/app/src/features/editor/word-paste.ts` |
| `notemax://` links on Android | Any app on the phone | `apps/app/src/features/phone/links.ts` |
| Community plugins | Their authors | `apps/app/src/plugins/community.ts` |
| Files opened from disk (Markdown, backups) | Whoever made the file | `apps/app/src/features/markdown-files/`, `packages/core/src/backup.ts` |
| Files in the Drive sync folder | The person, or anything with access to their Drive | `packages/core/src/drive.ts`, `packages/core/src/crypt.ts` |

## Risks and countermeasures

**Script injection through someone else's content.** A post or shared page
could carry HTML that runs a script in Notemax. That script could read every
page and the Google refresh token.

- `safeHtml` keeps an allow-list of tags, attributes and style properties.
  Links may only go to `http(s):` or `mailto:`, and pictures only to `https:`.
  Status: in place. Its tests are in `apps/app/test/safeHtml.test.ts`
  (**verified** by running them).
- Every built page carries a Content Security Policy (`securityPolicy()` in
  `apps/app/vite.config.ts`). Scripts load only from the app, `cdn.jsdelivr.net`
  (Python and C++ runtimes), the website and `blob:` URLs. No inline scripts or
  event handlers run. This covers the website and the desktop and Android
  windows, since all of them load the built `index.html`. Status: in place
  (**verified** by reading the config). `tauri.conf.json` sets `"csp": null`,
  so Tauri adds no policy of its own. The meta tag is the only one.
- The policy allows `'unsafe-eval'` because code pages run JavaScript with
  `new Function` in a worker. That weakens it for injected code that already
  runs, but it does not let injected HTML start a script. **Assumed**:
  checked by reasoning about CSP rules, not by an attack test.

**Community plugins run with full access.** A plugin is JavaScript loaded as a
module. It can read and change every note and send them anywhere. This is by
design. Countermeasures: Settings shows a warning before install, and starting
the app with `?safe` in the address loads no community plugins. Status:
accepted risk.

**Any Android app can open `notemax://open/...`.** Each action is fixed and
harmless: open a new note, open Today or Tasks, or save shared text as a new
note. A hostile app could still fill the notes list with junk notes. No link
runs a command or reads a page. Tests are in `apps/app/test/links.test.ts`.
Status: accepted risk (**verified** by reading `features/phone/links.ts`).

**Someone reads the Drive sync folder.** Files are sealed with AES-GCM under a
key made from the passphrase with PBKDF2-SHA-256 at 600,000 rounds
(`packages/core/src/crypt.ts`). AES-GCM also detects changed files. A weak
passphrase can still be guessed offline. Status: in place (**verified** by the
sync and Drive tests in `packages/core/test/`).

**Someone gets a share link.** The link holds the page key after `#`, which
browsers never send to a server. View links carry only the key that checks
signatures, so other copies refuse edits from them. Links made before view
links existed let anyone with them edit. Status: in place (**assumed**: the
signing path has no automated test; a test in `apps/app/test/` for
`features/share/room.ts` would check it).

**Shared workspaces are not end-to-end encrypted.** Their files are sealed,
but the key sits in the same database (`spaces.key`), and the database
functions hand it to anyone allowed in. Anyone with access to the Supabase
project can read every shared workspace. What protects them from other users
is that the tables have no policies, and every call goes through functions
that check the caller's role first. Status: accepted, but the app's wording
("kept on the Notemax server, encrypted") can read as more than it is
(**verified** by reading `supabase/migrations/20261109000000_shared_workspaces.sql`).
Whether each function checks roles correctly is **unknown**: no test runs them.

**The page lock is not encryption.** Locked pages stay as plain text on disk.
The lock hides them from casual eyes on a shared screen. Anyone with the device
files can read them. Status: accepted, and the app says so.

**Supabase tables.** Every table created in `supabase/migrations/` has row
level security turned on (**verified** by matching each `create table` with an
`enable row level security` line). Whether each policy is tight enough is
**unknown**: no test runs the policies against a database. A pgTAP or
Supabase local test would check it.

**The `google-token` function can be called with the public anon key.** Its
comment says "Verify JWT" lets only signed-in users call it. Supabase also
accepts the anon key, which ships in the app, as a valid JWT. So anyone can
call it. They still need a Google refresh token issued to Notemax, so they
gain nothing they could not get by refreshing that token themselves. The real
cost is free-tier invocations used up by abuse. **Verified** 2026-12-19: a
call with only the anon key and a fake refresh token got Google's
`invalid_grant`, not 401. Fix if needed: check `supabase.auth.getUser()` with the caller's token
inside the function.

**The Google refresh token sits in local storage.** It never syncs (it is not
in `SYNCED_PREFS`). A script injection could read it. The CSP and `safeHtml`
above are what stand between the two. Status: accepted.

**Secrets in the repo.** `.env` files are ignored by `.gitignore`. Only
`.env.example` is tracked. The Supabase anon key in the built app is public by
design. Row level security protects the data, not the key. Status: in place
(**verified** by `.gitignore` and `git ls-files`).

**Release tampering.** The desktop updater checks a minisign signature against
the public key in `tauri.conf.json`. Android checks the APK signature on
update. Status: in place (**assumed**: tested only by real updates, not by an
automated check).
