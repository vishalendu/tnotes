# TNotes

TNotes is a terminal notes app built with OpenTUI. Notes are plain Markdown-compatible files, grouped by project, with fast local search, `#tags`, `[[note links]]`, and backlinks.

## Install

```sh
npm install
```

## Run

```sh
npm start
```

Or build once and run the launcher:

```sh
npm run build
./bin/tnotes
```

The launcher uses Bun when available. OpenTUI needs Bun or Node with FFI enabled, so Bun is the simplest runtime.

## Build A Single Binary

```sh
npm run build:binary
```

This creates:

```sh
build/tnotes
```

Run it directly:

```sh
./build/tnotes
```

The binary is platform-specific. Build it on each target OS/CPU you want to use.

## Features

- Project picker on startup.
- First-run project creation when no projects exist.
- Project-scoped notes.
- Plain text Markdown-compatible note files.
- Note filenames follow the note title, such as `release-plan.md`.
- Create, edit, save, and delete notes.
- Delete confirmation with a second `Ctrl+D`.
- Fast in-memory search per project.
- `#tag` extraction from note bodies.
- Exact hashtag search.
- `[[Note Title]]` note links.
- Link picker while editing with `[[` or `Ctrl+K`.
- Missing linked notes can be created from the info pane.
- Backlinks show notes that reference the current note.
- Keyboard-first controls.
- Mouse click selection and mouse wheel scrolling in selectable panes.

## Storage

Notes are stored under:

```text
~/.local/share/tnotes/notes/<project>/
```

Example:

```text
~/.local/share/tnotes/notes/
  work/
    roadmap.md
    meeting-notes.md
  personal/
    books.md
```

Each note is one Markdown-compatible file:

```md
---
id: 20260614013000-roadmap
title: Roadmap
created_at: 2026-06-14T01:30:00.000Z
updated_at: 2026-06-14T01:30:00.000Z
---

Discuss [[MVP]] and #release.
```

You can edit these files outside TNotes. The app derives tags and links from note text when loading and saving.

When a note title changes, TNotes renames the note file to match the title on save. If another file already uses that name, TNotes appends a number.

## Projects

Projects are top-level folders inside the notes directory.

On startup:

- If projects exist, select one from the picker.
- If no projects exist, type a project name and press `Enter`.
- Project names are cleaned to filesystem-safe names.

Search, tags, links, and backlinks are scoped to the open project.

## Tags

Add tags directly in the note body:

```md
Finish API notes #work #project-alpha
```

Valid v1 tags:

- Start with `#`
- Use letters, numbers, `_`, or `-`
- Examples: `#work`, `#project-alpha`, `#2026`

Selecting a tag filters the note list to matching notes.

## Note Links

Reference another note with wiki-style links:

```md
See [[Roadmap]] before writing the release notes.
```

In the info pane:

- Existing links open the target note.
- Missing links create a new note with that title.
- Backlinks show other notes that link to the current note.

Links resolve only inside the current project.

## Search

Search is project-scoped and updates as you type.

Examples:

```text
roadmap
#work
#work release
```

Behavior:

- Plain text searches note titles and bodies.
- `#tag` searches exact tags.
- Mixed queries require both the tag and keyword to match.
- Keyword search is case-insensitive.

## Controls

```text
Ctrl+N  New note
Ctrl+S  Save note
Ctrl+F  Focus search
Ctrl+K  Insert note links
Ctrl+L  Focus notes list
Ctrl+E  Focus editor
Ctrl+D  Delete note, press twice to confirm
Ctrl+Q  Quit
Enter   Open selected project, note, tag, link, or backlink
Esc     Clear search
```

Mouse:

- Click projects, notes, tags, links, and backlinks to select/open.
- Use the mouse wheel to scroll long project, note, tag, link, and backlink lists.

## Project Structure

```text
.
  bin/tnotes        launcher script
  src/index.ts     OpenTUI app
  src/core.ts      project, note, tag, link, and search logic
  src/core.test.ts core tests
  spec.md          v1 product spec
  spec_v2.md       deferred v2 ideas
  package.json     scripts and dependencies
  tsconfig.json    TypeScript config
```

Generated files:

```text
dist/       TypeScript build output
build/      single-binary output
node_modules/
```

## Test

```sh
npm test
```
