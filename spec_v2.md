# TNotes V2 Spec

## Goal

Add power-user features after the v1 terminal notes app is stable. V2 should improve capture, linking, editing, and portability without changing the plain-text project storage model.

## Keep From V1

- Projects stay as top-level directories under `~/.local/share/tnotes/notes/`.
- Notes stay as markdown-compatible plain-text files.
- Tags and links remain readable outside the app.
- Search stays project-scoped by default.

## Candidate Features

### Quick Capture

- Add notes without opening the full TUI:

```text
tnotes add "Follow up with team #work"
tnotes add --project work --title "Meeting Notes" "Discuss [[Roadmap]]"
cat idea.md | tnotes add --project personal --title "Idea"
```

- If no project is provided, use the last opened project.
- If there is no last opened project, show the project picker.

### External Editor

- Add a command to open the current note in `$EDITOR`.
- Suggested shortcut: `Ctrl+O`.
- Reload the note after the editor exits.
- If the note changed externally while open, prompt before overwriting.

### Link Autocomplete

- When the user types `[[`, show a small picker of matching note titles.
- `Enter` inserts the selected link.
- If no matching note exists, offer to create one.
- Keep autocomplete scoped to the current project.

### Rename Link Maintenance

- When a note is renamed, find project-local links pointing to the old title.
- Prompt to update `[[Old Title]]` references to `[[New Title]]`.
- Default to updating links.
- Do not update links across projects.

### Better Tags

- Make tags case-insensitive for search and filtering.
- Preserve the first-seen casing for display.
- Support nested tags with `/`, such as `#work/client-a`.
- Selecting a parent nested tag shows child tags too, so `#work` matches `#work/client-a`.

### Recent Projects

- Remember recently opened projects.
- Show recent projects first in the startup picker.
- Store the list in:

```text
~/.local/share/tnotes/config.json
```

### Saved Searches

- Allow users to save common project-local searches.
- Saved searches can include keywords and hashtags.
- Show saved searches in the left sidebar below tags.

### Import Existing Markdown

- Import `.md` files into the current project.
- Preserve file names when possible.
- Generate missing front matter.
- Rebuild tags, links, backlinks, and search index after import.

### Export Project

- Export a project as a zip file containing the project directory.
- No custom export format.
- Keep exported notes readable as plain text.

### Optional Git Snapshots

- Optionally initialize a Git repo inside a project.
- Add a manual `Snapshot` command.
- Commit note changes with a timestamp message.
- Do not add automatic background sync in v2.

## V2 Acceptance Criteria

- A user can add a note from the command line without opening the TUI.
- A user can open the current note in `$EDITOR` and return to the app.
- Typing `[[` helps the user insert a valid note link.
- Renaming a note can update links to that note.
- Tags are case-insensitive and nested tags are supported.
- Existing markdown files can be imported into a project.
- A project can be exported as plain files.

## Still Not In V2

- No cloud sync.
- No accounts.
- No plugin system.
- No graph view.
- No encryption.
- No mobile app.

## Deliberate Simplifications

- ponytail: quick capture and `$EDITOR` cover most power-user workflows without building a complex editor.
- ponytail: Git snapshots are manual only; automatic sync can wait until users actually need it.
- ponytail: export is just a zip of plain files; custom formats create lock-in for no gain.
