<p align="center">
  <img src="apps/app/public/icon.svg" width="72" height="72" alt="">
</p>

<h1 align="center">Notemax</h1>

<p align="center">
  A local-first writing app for notes, chapters and books.<br>
  Write offline and export your work as Word, PDF or EPUB.
</p>

<p align="center">
  <a href="https://notemax.shiroorkar.com/?app"><b>Start writing</b></a> |
  <a href="#run-it-yourself">Run it yourself</a> |
  <a href="CHANGELOG.md">What's new</a>
</p>

<p align="center">
  <a href="https://github.com/vaibhavshiroorkar/notemax/actions/workflows/ci.yml"><img src="https://github.com/vaibhavshiroorkar/notemax/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

## Write your first chapter

Choose **New book**, give it a title and select **Add chapter**.
Write a few lines, then go back to the book. The outline now shows your chapter and its word count.
You can try this without an account. Your draft stays in this browser until you export it or set up sync.

![Creating a book in Notemax, writing the first chapter and returning to the outline](docs/screenshots/first-chapter.gif)

[See the editor](docs/screenshots/writing.png) or explore [how Notemax builds an EPUB](apps/app/src/features/export/epub.ts).

## Why Notemax

- **Local first.** Notes are saved on your device within a fraction of a second. No account needed, and everything works offline. The first start asks whether you want online features at all.
- **Made for long writing.** Notes become chapters with numbered subtopics inside them, and a book downloads as Word, PDF or EPUB.
- **Fast with thousands of notes.** Listing the notes and opening one are tested with 5,000 notes.
- **Yours to keep.** Optional sync goes through your own Google Drive, sealed with a passphrase so Google can't read it. Download everything as plain Markdown at any time.

## Features

**Write**
- A clean editor with headings, lists, to-dos, quotes, code, pictures and videos. Type `/` for blocks, or use Markdown shortcuts.
- Word-like formatting from the right sidebar: fonts, sizes, colors, highlight, alignment and spacing. Paste from Word or Google Docs and keep the formatting.
- `[[Links]]` between notes. Renaming a note never breaks them, and each page lists what links to it.
- Voice typing: speak and the words appear as you go.
- Show a note as one long page, or as A4 or Letter sheets with page numbers.
- Boards for sketching and diagrams, powered by Excalidraw. Type `/drawing` for a small one inside any note.
- Code pages: Python or JavaScript that runs right in the app, with its output below.

**Organize**
- Books with a description and chapters, each holding its numbered subtopics in its own page, with Next and Previous at the end of each. Read or write the whole book on one page.
- Folders, books and notes in one sidebar. Drag to sort, put pages inside pages, or pick several and move them together.
- Workspaces for separate parts of your life, arranged on Home, each lockable. Copy or move pages between them.
- Share a note by link and write in it together, live and end-to-end encrypted.
- Share a whole workspace with people by email or link, as viewers, editors or admins. A view link needs no account.
- A community: post notes and books, follow writers, and search everything posted.
- Journals with one entry per day, added with Next date or Choose date. Tabs, stars, tags, a calendar, and a graph of how your pages connect.
- Split view: drag tabs to any edge to work on pages side by side.
- A right sidebar you arrange: turn sections on and off, and drag them into tabs.
- Ctrl+K finds any page, any words inside your notes, or any command. The sidebar can search, sort, group and filter.

**Keep it safe**
- A status bar that always says whether your work is saved.
- Version history for every note, undo for page changes, a trash you can search and restore from, and downloads as text, Markdown, HTML, Word, PDF, EPUB, PNG or SVG.
- Sync notes and settings between devices through Google Drive, end-to-end encrypted, with live updates between open devices. A note edited on two devices keeps both changes, and Notemax asks which to keep.

**Make it yours**
- Light and dark themes, accent colors, fonts, text size and page width.
- Change any shortcut, hide features you don't use, or add [plugins](docs/plugins.md).
- Focus mode, quick settings (Ctrl+.) and a list of every shortcut (Ctrl+/).

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/book-dark.png" alt="A book with its chapters and word counts, in dark mode"></td>
    <td width="50%"><img src="docs/screenshots/graph-dark.png" alt="The graph of how pages link to each other"></td>
  </tr>
  <tr>
    <td align="center">Books with chapters and word counts</td>
    <td align="center">A graph of your links</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/phone.png" width="260" alt="Notemax on a phone">
</p>

## Get Notemax

- **On the web:** open [notemax.shiroorkar.com](https://notemax.shiroorkar.com). It installs as an app on a phone or computer and works offline. Notes stay in that browser until you sign in to sync them.
- **On the desktop:** an app built with Tauri, tested on Windows so far. It keeps your notes in one file on disk, sits in the tray, and opens quick capture with Ctrl+Alt+N from any app. Build it from source with `pnpm desktop:build`.

## Run it yourself

You need Node 22 or newer and [pnpm](https://pnpm.io). The desktop app also needs Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
pnpm install
pnpm dev             # web app at http://localhost:5173
pnpm desktop         # desktop app
pnpm test            # core and app tests
pnpm typecheck
pnpm build           # production build of the web app
pnpm desktop:build   # desktop installer
```

Accounts and sync are optional. To try them, copy `apps/app/.env.example` to `apps/app/.env` and fill in your own Supabase project.

## How it's built

React, Tiptap and Yjs in the browser, wrapped by Tauri on the desktop. Every note is a Yjs document saved as an append-only log, which is what lets devices edit offline and merge later without losing text. Each feature is a plugin, built with the same API that outside plugins use.

The [docs](docs/README.md) cover the features, how data and sync work, the history of the project and the decisions behind it. See [docs/architecture.md](docs/architecture.md) for the layout of the code and [docs/plugins.md](docs/plugins.md) to write a plugin.

## Roadmap

- Publishing a book as a fast public site

## Privacy

Notemax has no server that sees your notes. Read the [privacy policy](https://notemax.shiroorkar.com/privacy) and [terms](https://notemax.shiroorkar.com/terms).

## License

Copyright (c) 2026 Vaibhav Shiroorkar. All rights reserved.
