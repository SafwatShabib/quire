# Contributing to Quire

Thanks for helping. Quire is a small, focused app, so the best contributions keep it quiet and
simple.

## Set up

```bash
npm install
npm run dev
```

## Before you open a pull request

```bash
npm run format
npm run lint
npm run typecheck
```

All three should pass. If you changed export or storage code, open a book, make a change, and
export it to each format you touched.

## Guidelines

- Keep the book folder format backwards compatible. Old books must still open. If you add a
  field, treat a missing field as the default. See [docs/book-format.md](docs/book-format.md).
- The renderer must not read or write files itself. Add a typed IPC call in `src/preload` and a
  validated handler in `src/main/index.ts`.
- No network calls, accounts or telemetry. Quire works offline.
- Follow the existing design tokens in `src/renderer/src/styles.css` rather than adding one-off
  colors, and respect `prefers-reduced-motion`.
- Keep pull requests focused, and say what you tested.

## Reporting bugs

Open an issue with your operating system, what you did, what you expected and what happened.
If a book file looks wrong, attach `book.json` (not your chapters, unless you are happy to share
them).
