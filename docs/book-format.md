# Book folder format

A Quire book is a folder. Everything is JSON, written atomically (to a temporary file, then
renamed), so a crash cannot leave a half-written file.

```
my-novel/
├── book.json
├── bible.json
└── chapters/
    ├── 3f1c….json
    └── a9d0….json
```

## `book.json`

```json
{
  "title": "The Salt Road",
  "author": "Ines Calder",
  "goals": { "total": 60000, "daily": 1000 },
  "writing": { "2026-12-06": 640 },
  "chapters": [{ "id": "3f1c0f5e-…", "title": "The last ferry", "words": 3200 }]
}
```

| Field                        | Meaning                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `title`                      | The book's title.                                                                    |
| `author`                     | Optional. Used on export title pages and running headers.                            |
| `goals.total`, `goals.daily` | Optional word-count goals. A missing value means no goal.                            |
| `writing`                    | Net words written per local day, keyed by `YYYY-MM-DD`.                              |
| `chapters`                   | The chapter order. Each `id` names a file in `chapters/`. `words` is a cached count. |

Chapter ids may contain only letters, digits and hyphens.

## `chapters/<id>.json`

A [TipTap](https://tiptap.dev/) / ProseMirror document:

```json
{
  "type": "doc",
  "content": [
    {
      "type": "paragraph",
      "content": [{ "type": "text", "text": "The last ferry left Karrow at dusk." }]
    }
  ]
}
```

Supported nodes: paragraphs, headings (levels 1 and 2), block quotes, bullet and numbered lists,
horizontal rules (scene breaks) and hard breaks. Supported marks: bold, italic, code and links.

## `bible.json`

```json
{
  "entries": [
    {
      "id": "c1",
      "kind": "character",
      "name": "Ines Varga",
      "summary": "Ferry passenger searching for her mother",
      "body": "Free-form notes.",
      "aliases": "Ines",
      "when": ""
    }
  ]
}
```

`kind` is one of `character`, `place`, `event` or `note`. `aliases` (characters) is a
comma-separated list used to find mentions. `when` (events) is free text. Events appear in the
timeline in the order they are stored. A missing `bible.json` means an empty bible.
