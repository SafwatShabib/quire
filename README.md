<p align="center">
  <img src="resources/icon.png" alt="Quire logo" width="96">
</p>

<h1 align="center">Quire</h1>

<p align="center"><em>A quiet place to write a book.</em></p>

<p align="center">
  <a href="https://safwatshabib.github.io/quire/"><strong>Open Quire in your browser →</strong></a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2a4494"></a>
  <img alt="Platforms: Linux, Windows, macOS" src="https://img.shields.io/badge/platforms-Linux%20%7C%20Windows%20%7C%20macOS-555">
  <img alt="Built with Electron, React and TipTap" src="https://img.shields.io/badge/built%20with-Electron%20%C2%B7%20React%20%C2%B7%20TipTap-555">
</p>

<p align="center">
  <img src="docs/images/editor-dark.png" alt="Quire's editor in dark mode: chapter list on the left, a manuscript page in the middle" width="900">
</p>

Quire is a free, offline desktop app for writing novels and other long books. It gives you a
focused editor, a chapter binder, a story bible, word-count goals, and export to the formats
editors, agents and readers actually ask for. There is no account, no cloud and no AI. Your book
is a folder of plain files on your own disk.

<table>
  <tr>
    <td><img src="docs/images/welcome-dark.png" alt="The welcome screen"></td>
    <td><img src="docs/images/editor-light.png" alt="The editor in light mode"></td>
  </tr>
</table>

## Features

**Write & format**

- A distraction-free editor with bold, italic, underline, strikethrough, inline code, headings (`H1`–`H3`), bullet and numbered lists, block quotes, code blocks, scene breaks, links, text color, highlight, and alignment, plus a Focus mode (`Ctrl+\`) that hides the chapter list.
- **Illustrations & images:** Insert, drag-and-drop, or paste images directly into chapters, resize (`S` / `M` / `L`), align, and add captions.
- **Markdown mode (`MD`):** Toggle between the rich editor and raw Markdown source, or import `.md` files directly into any chapter.
- **Fonts & typography:** Choose from 7 bundled book and manuscript fonts (`Literata`, `EB Garamond`, `Merriweather`, `Instrument Sans`, `Courier Prime`, `Georgia`, `Times New Roman`) globally or inline, and customize font size, line spacing, paragraph style (indented or spaced blocks), and page width.
- Autosave while you type. Quire saves to disk as you go and again when you switch chapters or close the window.
- Light and dark themes that follow your system, with a responsive slide-over drawer for narrow windows and mobile screens.

**Design & protect**

- **Book covers:** Upload a custom cover image or design a typographic cover (`Classic`, `Modern`, `Minimal`) with a subtitle and custom color palette.
- **Watermarks:** Add customizable watermarks (`DRAFT`, `CONFIDENTIAL`, `ADVANCE READER COPY`, or custom text) with opacity, angle, size, and color controls, previewed live on the page and included in PDF and Word exports.

<p align="center">
  <img src="docs/images/book-design-dark.png" alt="Book design and style dialog: book cover, watermark, and typography settings" width="900">
</p>

**Organise**

- A binder of chapters you can drag to reorder, rename, add and delete. Each chapter shows its
  word count as a small stack of page edges, drawn to scale against your longest chapter.

**Remember**

- A story bible with characters, places, a numbered timeline and free notes.
- Characters can have aliases. Each entry lists the chapters that mention it, and you can click
  through to them.

<p align="center">
  <img src="docs/images/story-bible-dark.png" alt="The story bible, showing a character entry and where it appears in the manuscript" width="900">
</p>

**Keep going**

- Optional goals for total book length and for each day, with progress bars in the binder.
- A daily count of net words written, stored by local date.

**Hand it in**

- **Word (.docx):** standard manuscript format with optional cover page, title page, custom or Times font, double spacing, illustrations, and a running header (`Surname / TITLE / page`, with watermark label if enabled).
- **PDF:** a 6 × 9 inch book layout with optional cover page, bundled book fonts, illustrations, page numbers, and full-page watermarks.
- **EPUB 3:** for e-readers, with cover image support, embedded illustrations, and a table of contents.
- **Markdown:** the whole book as one plain-text file.

<p align="center">
  <img src="docs/images/export-light.png" alt="The export dialog in light mode, with Word, PDF, EPUB and Markdown options" width="900">
</p>

## Your files are yours

A Quire book is an ordinary folder. Open it in any editor, back it up with any tool, and keep it
in git if you like. See [docs/book-format.md](docs/book-format.md) for the exact layout.

```
my-novel/
├── book.json        title, author, goals, chapter order
├── bible.json       characters, places, timeline, notes
└── chapters/
    └── <id>.json    one file per chapter
```

## Use it in your browser

No install needed: **https://safwatshabib.github.io/quire/**

The web version is the same app. Because a browser cannot read or write folders on its own, it
keeps your books in the browser's own storage (IndexedDB) on that device. That has a few
consequences:

- Books are **local to that browser and device**. Nothing is uploaded anywhere.
- Clearing site data, or using a private window, removes them. Quire asks the browser to keep
  them, but you should still download a **Backup (.zip)** from Export now and then.
- A backup uses the same layout as a desktop book folder, so you can move a book between the web
  and desktop apps. In the desktop app, unzip it into a folder and use **Open a book folder**. In
  the web app, choose **Import a backup**.
- Word, EPUB and Markdown exports download as files. PDF opens your browser's print window: choose
  **Save as PDF** (page numbers need a recent Chrome or Edge).

## Install

Quire is not on a package store yet. Build it from source (below), or download a package from the
[Releases](../../releases) page.

On Linux, make the AppImage executable and run it:

```bash
chmod +x quire-1.2.0.AppImage
./quire-1.2.0.AppImage
```

On Windows, run `quire-1.2.0-setup.exe`. On macOS, open the `.dmg` that matches your Mac
(`arm64` for Apple Silicon, `x64` for Intel) and drag Quire to Applications.

The Windows and macOS builds are **not code-signed**, so the first launch needs one extra step:

- **Windows:** SmartScreen shows "Windows protected your PC". Click **More info**, then **Run anyway**.
- **macOS:** Gatekeeper may say the app is damaged or from an unidentified developer. Right-click
  Quire and choose **Open**, or run `xattr -cr /Applications/Quire.app` once.

On Debian, Ubuntu and derivatives, install the `.deb` instead:

```bash
sudo apt install ./quire_1.2.0_amd64.deb
```

## Build from source

You need [Node.js](https://nodejs.org/) 20.19 or newer (or 22.12+) and npm.

```bash
git clone https://github.com/SafwatShabib/quire.git
cd quire
npm install
npm run dev
```

Build an installable package for your platform:

```bash
npm run build:linux   # AppImage
npm run build:win     # NSIS installer
npm run build:mac     # dmg (unsigned)
```

Packages are written to `dist/`. The Windows and macOS packages are built by [a GitHub Actions workflow](.github/workflows/release.yml).

### Other scripts

| Command             | What it does                             |
| ------------------- | ---------------------------------------- |
| `npm run typecheck` | Type-checks the main and renderer code   |
| `npm run lint`      | Runs ESLint                              |
| `npm run format`    | Formats the code with Prettier           |
| `npm run build`     | Type-checks and builds without packaging |

## How it is built

- **Browser version:** the same React renderer, with `window.api` backed by IndexedDB
  (`src/renderer/src/web/webApi.ts`). The Word, EPUB, Markdown and PDF builders live in
  `src/shared/exportBuilders.ts` and are used by both builds.
- **Electron** shell with a separate main process (file access, export) and renderer (the UI).
  The renderer never touches the disk directly. It talks to the main process over a small, typed
  IPC surface, and the main process only reads and writes the book folder you picked.
- **React + TypeScript** UI, built with **electron-vite**.
- **TipTap** (ProseMirror) for the editor.
- **docx** and **JSZip** for Word and EPUB. PDF is rendered by Chromium's `printToPDF`.
- Fonts (`Literata`, `EB Garamond`, `Merriweather`, `Instrument Sans`, `Courier Prime`) are bundled, so Quire works fully offline.

```
src/
├── main/        window, IPC, storage.ts (book files), exporter.ts
├── preload/     the typed bridge exposed to the renderer
├── shared/      export builders and types used by desktop and web
└── renderer/    React app: App.tsx, components/, useBible.ts, styles.css
```

## Known limitations

- The web version was tested in Chromium only. It has not been tried in Safari or Firefox, and print-to-PDF page numbers need a recent Chrome or Edge.
- Tested on Linux only. The Windows and macOS packages build in CI but I have not run them.
- Word output has been checked in LibreOffice, not in Microsoft Word.
- The daily word count is net words, so deleting text lowers it (never below zero).
- There is no spell check, find and replace, or version history yet.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Safwat Shabib. Free to use, change and share, including commercially.
Literata, EB Garamond, Merriweather, Instrument Sans and Courier Prime are licensed under the SIL Open Font License.
