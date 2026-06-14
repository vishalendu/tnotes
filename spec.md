# TNotes Spec

## Goal

Build a modern, keyboard-first terminal notes app using OpenTUI. The app should make it fast to create, edit, tag, search, and link project-scoped plain-text notes without leaving the terminal.

## Non-Goals

- No sync, accounts, encryption, or collaboration in the first version.
- No custom markup format beyond plain text plus `#tags` and `[[note links]]`.
- No plugin system or theme marketplace.
- No cross-project search or links in v1.

## Target User

A developer or terminal-heavy user who wants quick local notes with reliable search and lightweight linking.

## Core Features

### Notes

- Create, edit, rename, delete, and duplicate notes.
- Notes are plain text.
- Notes always belong to the currently opened project.
- Each note has:
  - `id`
  - `title`
  - `body`
  - `created_at`
  - `updated_at`
  - derived `tags`
  - derived `links`

### Projects

- Projects are top-level directories inside the notes storage directory.
- On app startup, ask the user which project to open.
- If no projects exist, ask the user to create the first project.
- The user can create another project from the project picker.
- Opening a project loads only that project's notes, tags, links, search results, and backlinks.
- Project names must be filesystem-safe:
  - trim leading/trailing whitespace
  - replace spaces with `-`
  - allow letters, numbers, `_`, and `-`
  - reject empty names

### Tags

- Any `#word` in a note body is treated as a tag.
- Valid tags:
  - start with `#`
  - contain letters, numbers, `_`, or `-`
  - examples: `#work`, `#project-alpha`, `#2026`
- Tags are derived from note text, not stored separately as user-managed metadata.
- Selecting a tag filters the note list to notes containing that tag.

### Links

- Notes can link to other notes with `[[Note Title]]`.
- If a linked note exists, selecting the link opens it.
- If it does not exist, selecting the link offers to create it.
- Backlinks show notes that link to the current note.

### Search

- Fast project-wide search across note titles, bodies, and tags.
- Search query behavior:
  - plain text searches title and body
  - `#tag` filters by tag
  - mixed query like `#work invoice` filters by tag and text
- Results update as the user types.
- Search should feel instant for normal project sizes by using an in-memory index built when a project opens.
- Keywords are matched case-insensitively.
- Hashtag searches match derived tags exactly, so `#work` matches `#work` but not `#workout`.

## Interface

Use OpenTUI to build a single-screen terminal app with these regions:

- Left sidebar: notes list and tag filters.
- Main pane: note editor.
- Right pane: note metadata, tags, links, and backlinks.
- Bottom bar: active shortcuts and status messages.

Minimum layout:

```text
┌ Notes / Tags ─────┬ Editor ─────────────────────────┬ Info ───────┐
│ Search...         │ Title                           │ Tags         │
│                   │                                 │ #work        │
│ Notes             │ Body text with #tags and        │ #idea        │
│ - Today           │ [[linked notes]].               │              │
│ - Project Alpha   │                                 │ Links        │
│                   │                                 │ [[Today]]    │
│ Tags              │                                 │              │
│ #work             │                                 │ Backlinks    │
│ #idea             │                                 │ Project Alpha│
└───────────────────┴─────────────────────────────────┴─────────────┘
  Ctrl+N New  Ctrl+S Save  Ctrl+F Search  Ctrl+Q Quit
```

### Keyboard Shortcuts

- `Ctrl+N`: new note
- `Ctrl+S`: save note
- `Ctrl+F`: focus search
- `Ctrl+L`: focus notes list
- `Ctrl+E`: focus editor
- `Ctrl+D`: delete note, with confirmation
- `Enter`: open selected note, tag, or link
- `Esc`: clear search or close modal
- `Ctrl+Q`: quit

### Mouse Support

- Enable terminal mouse support when available.
- Mouse wheel scrolls long lists and panes:
  - project picker
  - notes list
  - tag list
  - links and backlinks
  - editor body
- Clicking a project opens it from the startup project picker.
- Clicking a note selects and opens it.
- Clicking a tag filters notes by that tag.
- Clicking a link or backlink opens the target note.
- Keyboard navigation remains fully supported when mouse support is unavailable.

## Storage

Store notes locally under:

```text
~/.local/share/tnotes/notes/<project>/
```

Projects are directories:

```text
~/.local/share/tnotes/notes/
  work/
    project-alpha.md
  personal/
    books.md
```

Each note is one markdown-compatible text file inside its project directory:

```text
---
id: 20260614-153000-project-alpha
title: Project Alpha
created_at: 2026-06-14T15:30:00+05:30
updated_at: 2026-06-14T15:30:00+05:30
---

Body with #tags and [[links]].
```

Use the filesystem as the database for v1. Build an in-memory index when a project opens and refresh it after saves.

## Search Index

- Build one in-memory index for the currently opened project.
- Index fields:
  - note title keywords
  - note body keywords
  - exact hashtags
- Rebuild or update the index after note create, save, rename, or delete.
- Keep search project-scoped; do not scan other project directories during active search.
- For v1, a simple token map is enough:

```ts
type SearchIndex = {
  byKeyword: Map<string, Set<string>>;
  byTag: Map<string, Set<string>>;
};
```

## Parsing Rules

Tag regex:

```text
/(^|\\s)#([A-Za-z0-9_-]+)/g
```

Link regex:

```text
/\\[\\[([^\\]]+)\\]\\]/g
```

Title resolution:

- Match links case-insensitively against note titles.
- Resolve links only within the current project.
- If multiple notes have the same title, prefer the most recently updated note.
- Prevent duplicate titles in normal create/rename flows.

## Data Model

```ts
type Note = {
  id: string;
  project: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  path: string;
  tags: string[];
  links: string[];
};
```

## Implementation Plan

1. Scaffold a TypeScript CLI app.
2. Implement the startup project picker and first-project creation flow.
3. Add OpenTUI rendering with the four main regions.
4. Implement project-scoped note file load/save/delete.
5. Implement tag and link extraction.
6. Build the fast in-memory keyword and hashtag search index for the current project.
7. Wire keyboard navigation and editor state.
8. Add mouse click and scroll handling for selectable and scrollable panes.
9. Add link opening, missing-link creation, and backlinks.
10. Add one small test file covering project name cleanup, tag parsing, link parsing, and search filtering.

## Acceptance Criteria

- The app starts with `tnotes`.
- On startup, the app asks which project to open.
- If there are no projects, the app asks the user to create one.
- A project can be selected with keyboard or mouse click.
- Notes are stored under `~/.local/share/tnotes/notes/<project>/`.
- A user can create a note, type `#tags`, save it, quit, restart, and see the note again.
- Reopening the same project shows its notes.
- Opening another project does not show notes from the previous project.
- Long note, tag, link, and backlink lists can be scrolled with the mouse wheel.
- A note can be selected with keyboard or mouse click.
- Selecting `#tag` shows only matching notes.
- Searching by keyword filters notes by title/body and updates as the user types.
- Searching by hashtag filters notes by exact tag match.
- Searching `#tag text` filters by both exact tag and keyword.
- `[[Note Title]]` links open existing notes.
- Missing `[[Note Title]]` links can create a new note.
- Backlinks appear for the current note.
- Notes remain readable and editable as plain text files outside the app.

## Deliberate Simplifications

- ponytail: filesystem storage is enough for v1; add SQLite only if note count or query speed becomes a real problem.
- ponytail: simple in-memory search is enough for v1; add fuzzy search or SQLite FTS only if users hit real scale limits.
- ponytail: tags and links are derived on save/load; add incremental parsing only if startup becomes slow.
- ponytail: projects are directories; add project metadata only when projects need settings.
- ponytail: local-only notes avoid sync conflict handling until sync is explicitly needed.
