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

- **Background sync on Android (spike).** Branch `spike/background-wake`
  (local only). Measured on the emulator (Android API 37), 2026-11-27 and
  2026-12-02:
  - Verified: a WorkManager job fires in the background after 15 to 23
    minutes, the process is alive, and `evaluateJavascript` runs the page's
    code (`visible=hidden`).
  - Verified: a `fetch` started by that code never finishes within 30 s.
    Resuming the WebView for the job (`WebView.onResume()`) did not change it.
  - Unknown: why. Next checks: whether the renderer process is frozen
    (`dumpsys activity` freezer state), and whether a fetch made natively
    in Kotlin from the job succeeds.
  - If JS cannot do network work in the background, sync has to move into
    native code (Kotlin or Rust) for background runs.
- **TeaVM upstream.** teavm.org now serves a different `compiler.wasm` than the
  one in `vendor/teavm/`. Decide whether to test and take the new build. See
  the steps at the top of `scripts/copy-runtimes.mjs`.

## Suggestions (not started)

- Android themed (monochrome) icon for Android 13+ themed icons.
- `docs/SECURITY.md`, now that the app takes outside input from shared text
  and `notemax://` links.
- On a phone, Back closes the open sidebar or menu before leaving the page.
