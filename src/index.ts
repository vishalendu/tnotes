#!/usr/bin/env node
import {
  BoxRenderable,
  createCliRenderer,
  InputRenderable,
  InputRenderableEvents,
  MouseButton,
  SelectRenderable,
  SelectRenderableEvents,
  TextareaRenderable,
  TextRenderable,
  type CliRenderer,
  type KeyEvent,
  type MouseEvent,
  type SelectOption,
} from "@opentui/core";
import {
  buildSearchIndex,
  createNote,
  createProject,
  deleteNote,
  findBacklinks,
  listProjects,
  loadProjectNotes,
  rankLinkTitles,
  saveNote,
  searchNotes,
  type Note,
  type SearchIndex,
} from "./core.js";

type FocusTarget = "project-list" | "project-input" | "search" | "notes" | "tags" | "title" | "body";
type LinkPickerOption = { type: "note"; title: string } | { type: "create"; title: string };

const colors = {
  bg: "#111318",
  panel: "#181b21",
  panel2: "#20242c",
  border: "#4b5563",
  accent: "#8bd3ff",
  text: "#e5e7eb",
  muted: "#9ca3af",
  selected: "#2f455c",
  warn: "#fca5a5",
};

let renderer: CliRenderer;
let project = "";
let projects: string[] = [];
let notes: Note[] = [];
let filteredNotes: Note[] = [];
let index: SearchIndex = { byKeyword: new Map(), byTag: new Map() };
let current: Note | null = null;
let searchQuery = "";
let status = "";
let dirty = false;
let focusTarget: FocusTarget = "project-list";

let projectSelect: SelectRenderable | null = null;
let projectInput: InputRenderable | null = null;
let searchInput: InputRenderable | null = null;
let notesSelect: SelectRenderable | null = null;
let tagsSelect: SelectRenderable | null = null;
let infoSelect: SelectRenderable | null = null;
let titleInput: InputRenderable | null = null;
let bodyInput: TextareaRenderable | null = null;
let linkPickerSelect: SelectRenderable | null = null;
let pendingDeleteId = "";
let linkPickerOpen = false;
let linkPickerStart = 0;
let linkPickerQuery = "";
let bodyCursorOffset = 0;
let selectedLinkTitles = new Set<string>();

renderer = await createCliRenderer({
  useMouse: true,
  enableMouseMovement: false,
  targetFps: 30,
  maxFps: 30,
  exitOnCtrlC: false,
  backgroundColor: colors.bg,
});

renderer.keyInput.on("keypress", async (key) => {
  if (key.ctrl && key.name === "k" && current) {
    openManualLinkPicker();
    key.stopPropagation();
    key.preventDefault();
    return;
  }
  if (linkPickerOpen && handleLinkPickerKey(key)) return;
  if (key.ctrl && key.name === "q") quit();
  if (key.ctrl && key.name === "n" && project) await newNote();
  if (key.ctrl && key.name === "s" && current) await persistCurrent();
  if (key.ctrl && key.name === "d" && current) await removeCurrent();
  if (key.ctrl && key.name === "f") focus("search");
  if (key.ctrl && key.name === "l") focus("notes");
  if (key.ctrl && key.name === "e") focus("body");
  if (key.name === "escape") {
    searchQuery = "";
    searchInput && (searchInput.value = "");
    refreshFilteredNotes();
    renderApp();
  }
});

await showProjectPicker();
renderer.start();

async function showProjectPicker(): Promise<void> {
  projects = await listProjects();
  clearRoot();

  const shell = new BoxRenderable(renderer, {
    id: "project-shell",
    flexDirection: "column",
    width: "100%",
    height: "100%",
    padding: 2,
    backgroundColor: colors.bg,
  });

  const box = new BoxRenderable(renderer, {
    id: "project-box",
    title: projects.length ? "Open Project" : "Create Project",
    border: true,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    width: "100%",
    height: "100%",
    padding: 1,
    flexDirection: "column",
  });

  const help = new TextRenderable(renderer, {
    id: "project-help",
    content: projects.length
      ? "Select a project or type a new project name below."
      : "No projects found. Type a project name and press Enter.",
    height: 1,
    fg: colors.muted,
  });

  projectSelect = new SelectRenderable(renderer, {
    id: "project-select",
    options: projects.map((name) => ({ name, description: "project", value: name })),
    flexGrow: 1,
    showDescription: false,
    showScrollIndicator: true,
    backgroundColor: colors.panel,
    focusedBackgroundColor: colors.panel2,
    selectedBackgroundColor: colors.selected,
    textColor: colors.text,
    selectedTextColor: colors.accent,
    onMouseDown: (event) => clickSelect(projectSelect, event, openSelectedProject),
    onMouseScroll: (event) => scrollSelect(projectSelect, event),
  });
  projectSelect.on(SelectRenderableEvents.ITEM_SELECTED, async (_idx, option: SelectOption) => {
    await openProject(String(option.value));
  });

  projectInput = new InputRenderable(renderer, {
    id: "project-input",
    placeholder: "new-project",
    backgroundColor: colors.panel2,
    focusedBackgroundColor: colors.panel2,
    textColor: colors.text,
    focusedTextColor: colors.text,
  });
  projectInput.on(InputRenderableEvents.ENTER, async (value: string) => {
    await createAndOpenProject(value);
  });

  const footer = new TextRenderable(renderer, {
    id: "project-footer",
    content: footerText(),
    height: 1,
    fg: colors.muted,
  });

  box.add(help);
  box.add(projectSelect);
  box.add(projectInput);
  box.add(footer);
  shell.add(box);
  renderer.root.add(shell);

  focus(projects.length ? "project-list" : "project-input");
  renderer.requestRender();
}

async function openSelectedProject(): Promise<void> {
  const option = projectSelect?.getSelectedOption();
  if (option) await openProject(String(option.value));
}

async function createAndOpenProject(input: string): Promise<void> {
  try {
    await openProject(await createProject(input));
  } catch (error) {
    status = error instanceof Error ? error.message : "Could not create project.";
    await showProjectPicker();
  }
}

async function openProject(name: string): Promise<void> {
  project = name;
  notes = await loadProjectNotes(project);
  index = buildSearchIndex(notes);
  current = notes[0] ?? (await createNote(project, "Untitled"));
  if (notes.length === 0 && current) notes = [current];
  index = buildSearchIndex(notes);
  refreshFilteredNotes();
  status = `Opened ${project}`;
  dirty = false;
  renderApp();
}

function renderApp(): void {
  clearRoot();

  const root = new BoxRenderable(renderer, {
    id: "app-root",
    flexDirection: "column",
    width: "100%",
    height: "100%",
    backgroundColor: colors.bg,
  });

  const main = new BoxRenderable(renderer, {
    id: "main",
    flexGrow: 1,
    flexDirection: "row",
    backgroundColor: colors.bg,
  });

  const left = new BoxRenderable(renderer, {
    id: "left",
    title: ` ${project} `,
    width: 32,
    height: "100%",
    border: true,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    padding: 1,
    flexDirection: "column",
  });

  searchInput = new InputRenderable(renderer, {
    id: "search",
    value: searchQuery,
    placeholder: "search or #tag",
    backgroundColor: colors.panel2,
    focusedBackgroundColor: colors.panel2,
    textColor: colors.text,
    focusedTextColor: colors.text,
  });
  searchInput.on(InputRenderableEvents.INPUT, (value: string) => {
    searchQuery = value;
    refreshFilteredNotes();
    updateLists();
  });

  notesSelect = new SelectRenderable(renderer, {
    id: "notes",
    options: noteOptions(),
    flexGrow: 1,
    showDescription: true,
    showScrollIndicator: true,
    backgroundColor: colors.panel,
    focusedBackgroundColor: colors.panel2,
    selectedBackgroundColor: colors.selected,
    textColor: colors.text,
    selectedTextColor: colors.accent,
    descriptionColor: colors.muted,
    selectedDescriptionColor: colors.text,
    onMouseDown: (event) => clickSelect(notesSelect, event, openSelectedNote),
    onMouseScroll: (event) => scrollSelect(notesSelect, event),
  });
  notesSelect.on(SelectRenderableEvents.ITEM_SELECTED, async (_idx, option: SelectOption) => {
    await openNoteById(String(option.value));
  });

  tagsSelect = new SelectRenderable(renderer, {
    id: "tags",
    options: tagOptions(),
    height: 8,
    showDescription: false,
    showScrollIndicator: true,
    backgroundColor: colors.panel,
    focusedBackgroundColor: colors.panel2,
    selectedBackgroundColor: colors.selected,
    textColor: colors.text,
    selectedTextColor: colors.accent,
    onMouseDown: (event) => clickSelect(tagsSelect, event, selectTag),
    onMouseScroll: (event) => scrollSelect(tagsSelect, event),
  });
  tagsSelect.on(SelectRenderableEvents.ITEM_SELECTED, (_idx, option: SelectOption) => {
    setSearch(String(option.value));
  });

  const editor = new BoxRenderable(renderer, {
    id: "editor",
    title: current ? ` ${current.title}${dirty ? " *" : ""} ` : " Note ",
    flexGrow: 1,
    height: "100%",
    border: true,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    padding: 1,
    flexDirection: "column",
  });

  titleInput = new InputRenderable(renderer, {
    id: "title",
    value: current?.title ?? "",
    placeholder: "Title",
    backgroundColor: colors.panel2,
    focusedBackgroundColor: colors.panel2,
    textColor: colors.text,
    focusedTextColor: colors.text,
  });
  titleInput.on(InputRenderableEvents.INPUT, () => markDirty());

  bodyInput = new TextareaRenderable(renderer, {
    id: "body",
    initialValue: current?.body ?? "",
    flexGrow: 1,
    wrapMode: "word",
    backgroundColor: colors.panel,
    focusedBackgroundColor: colors.panel,
    textColor: colors.text,
    focusedTextColor: colors.text,
    onContentChange: () => {
      markDirty();
      updateLinkPickerFromEditor();
    },
    onCursorChange: () => updateLinkPickerFromEditor(),
  });
  bodyInput.cursorOffset = Math.min(bodyCursorOffset, current?.body.length ?? 0);

  if (linkPickerOpen) {
    linkPickerSelect = new SelectRenderable(renderer, {
      id: "link-picker",
      options: linkPickerOptions(),
      height: 7,
      showDescription: true,
      showScrollIndicator: true,
      backgroundColor: colors.panel2,
      focusedBackgroundColor: colors.panel2,
      selectedBackgroundColor: colors.selected,
      textColor: colors.text,
      selectedTextColor: colors.accent,
      descriptionColor: colors.muted,
      selectedDescriptionColor: colors.text,
      onMouseDown: (event) => clickSelect(linkPickerSelect, event, toggleSelectedLink),
      onMouseScroll: (event) => scrollSelect(linkPickerSelect, event),
    });
    linkPickerSelect.on(SelectRenderableEvents.ITEM_SELECTED, () => insertSelectedLinks());
  } else {
    linkPickerSelect = null;
  }

  const right = new BoxRenderable(renderer, {
    id: "info",
    title: " Info ",
    width: 30,
    height: "100%",
    border: true,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    padding: 1,
  });

  infoSelect = new SelectRenderable(renderer, {
    id: "info-select",
    options: infoOptions(),
    width: "100%",
    height: "100%",
    showDescription: true,
    showScrollIndicator: true,
    backgroundColor: colors.panel,
    focusedBackgroundColor: colors.panel2,
    selectedBackgroundColor: colors.selected,
    textColor: colors.text,
    selectedTextColor: colors.accent,
    descriptionColor: colors.muted,
    selectedDescriptionColor: colors.text,
    onMouseDown: (event) => clickSelect(infoSelect, event, openInfoSelection),
    onMouseScroll: (event) => scrollSelect(infoSelect, event),
  });
  infoSelect.on(SelectRenderableEvents.ITEM_SELECTED, async (_idx, option: SelectOption) => {
    await handleInfoOption(option);
  });

  const footer = new TextRenderable(renderer, {
    id: "footer",
    content: footerText(),
    height: 1,
    bg: colors.panel2,
    fg: colors.muted,
  });

  left.add(searchInput);
  left.add(notesSelect);
  left.add(tagsSelect);
  editor.add(titleInput);
  editor.add(bodyInput);
  if (linkPickerSelect) editor.add(linkPickerSelect);
  right.add(infoSelect);
  main.add(left);
  main.add(editor);
  main.add(right);
  root.add(main);
  root.add(footer);
  renderer.root.add(root);

  focus(focusTarget);
  renderer.requestRender();
}

function updateLists(): void {
  if (notesSelect) notesSelect.options = noteOptions();
  if (tagsSelect) tagsSelect.options = tagOptions();
  renderer.requestRender();
}

function refreshFilteredNotes(): void {
  filteredNotes = searchNotes(notes, index, searchQuery);
}

function noteOptions(): SelectOption[] {
  return filteredNotes.map((note) => ({
    name: note.title,
    description: note.tags.join(" ") || note.updatedAt.slice(0, 10),
    value: note.id,
  }));
}

function tagOptions(): SelectOption[] {
  const tags = [...new Set(notes.flatMap((note) => note.tags))].sort();
  return tags.map((tag) => ({ name: tag, description: "", value: tag }));
}

function linkPickerOptions(): SelectOption[] {
  const byTitle = new Map(notes.filter((note) => note.id !== current?.id).map((note) => [note.title, note]));
  const matches = rankLinkTitles([...byTitle.keys()], linkPickerQuery).map((title) => byTitle.get(title)).filter((note) => note !== undefined);

  if (matches.length === 0 && linkPickerQuery.trim()) {
    return [{ name: `Create "${linkPickerQuery.trim()}"`, description: "missing link", value: { type: "create", title: linkPickerQuery.trim() } }];
  }

  return matches.map((note) => ({
    name: `${selectedLinkTitles.has(note.title) ? "[x]" : "[ ]"} ${note.title}`,
    description: note.tags.join(" ") || note.updatedAt.slice(0, 10),
    value: { type: "note", title: note.title },
  }));
}

async function openSelectedNote(): Promise<void> {
  const option = notesSelect?.getSelectedOption();
  if (option) await openNoteById(String(option.value));
}

async function openNoteById(id: string): Promise<void> {
  if (dirty) await persistCurrent();
  current = notes.find((note) => note.id === id) ?? current;
  bodyCursorOffset = 0;
  dirty = false;
  focusTarget = "body";
  renderApp();
}

function selectTag(): void {
  const option = tagsSelect?.getSelectedOption();
  if (option) setSearch(String(option.value));
}

function setSearch(query: string): void {
  searchQuery = query;
  searchInput && (searchInput.value = query);
  refreshFilteredNotes();
  updateLists();
}

async function newNote(): Promise<void> {
  if (dirty) await persistCurrent();
  const title = `Untitled ${notes.length + 1}`;
  current = await createNote(project, title);
  bodyCursorOffset = 0;
  notes = [current, ...notes];
  index = buildSearchIndex(notes);
  refreshFilteredNotes();
  dirty = false;
  focusTarget = "title";
  status = "Created note";
  renderApp();
}

async function persistCurrent(): Promise<void> {
  if (!current) return;
  current.title = titleInput?.value.trim() || current.title || "Untitled";
  current.body = bodyInput?.plainText ?? current.body;
  bodyCursorOffset = bodyInput?.cursorOffset ?? 0;
  current = await saveNote(current);
  notes = notes.map((note) => (note.id === current?.id ? current : note));
  index = buildSearchIndex(notes);
  refreshFilteredNotes();
  dirty = false;
  status = "Saved";
  renderApp();
}

async function removeCurrent(): Promise<void> {
  if (!current) return;
  if (pendingDeleteId !== current.id) {
    pendingDeleteId = current.id;
    status = "Press Ctrl+D again to delete";
    renderApp();
    return;
  }
  const removed = current;
  await deleteNote(removed);
  pendingDeleteId = "";
  notes = notes.filter((note) => note.id !== removed.id);
  current = notes[0] ?? null;
  index = buildSearchIndex(notes);
  refreshFilteredNotes();
  dirty = false;
  status = "Deleted note";
  renderApp();
}

function markDirty(): void {
  if (!current) return;
  dirty = true;
  status = "Unsaved changes";
}

function openManualLinkPicker(): void {
  if (!bodyInput) return;
  const active = activeLinkAtCursor();
  if (!active) bodyInput.insertText("[[");
  updateLinkPickerFromEditor(true);
}

function updateLinkPickerFromEditor(force = false): void {
  if (!bodyInput || !current) return;
  const active = activeLinkAtCursor();
  if (!active) {
    if (linkPickerOpen && !force) closeLinkPicker();
    return;
  }

  linkPickerOpen = true;
  linkPickerStart = active.start;
  linkPickerQuery = active.query;
  if (linkPickerSelect) {
    linkPickerSelect.options = linkPickerOptions();
    renderer.requestRender();
  } else {
    current.body = bodyInput.plainText;
    bodyCursorOffset = bodyInput.cursorOffset;
    renderApp();
  }
}

function activeLinkAtCursor(): { start: number; query: string } | null {
  if (!bodyInput) return null;
  const cursor = bodyInput.cursorOffset;
  const beforeCursor = bodyInput.plainText.slice(0, cursor);
  const start = beforeCursor.lastIndexOf("[[");
  if (start === -1 || beforeCursor.slice(start + 2).includes("]")) return null;
  const query = beforeCursor.slice(start + 2);
  if (query.includes("\n")) return null;
  return { start, query };
}

function handleLinkPickerKey(key: KeyEvent): boolean {
  if (key.name === "escape") {
    closeLinkPicker();
    key.stopPropagation();
    key.preventDefault();
    return true;
  }
  if (key.name === "up") {
    linkPickerSelect?.moveUp();
    key.stopPropagation();
    key.preventDefault();
    return true;
  }
  if (key.name === "down") {
    linkPickerSelect?.moveDown();
    key.stopPropagation();
    key.preventDefault();
    return true;
  }
  if (key.name === "space" || key.sequence === " ") {
    toggleSelectedLink();
    key.stopPropagation();
    key.preventDefault();
    return true;
  }
  if (key.name === "return" || key.name === "enter") {
    insertSelectedLinks();
    key.stopPropagation();
    key.preventDefault();
    return true;
  }
  return false;
}

function toggleSelectedLink(): void {
  const option = linkPickerSelect?.getSelectedOption();
  const value = option?.value as LinkPickerOption | undefined;
  if (!value) return;
  if (value.type === "create") {
    selectedLinkTitles = new Set([value.title]);
  } else if (selectedLinkTitles.has(value.title)) {
    selectedLinkTitles.delete(value.title);
  } else {
    selectedLinkTitles.add(value.title);
  }
  if (linkPickerSelect) linkPickerSelect.options = linkPickerOptions();
  renderer.requestRender();
}

function insertSelectedLinks(): void {
  if (!bodyInput) return;
  const option = linkPickerSelect?.getSelectedOption();
  const value = option?.value as LinkPickerOption | undefined;
  const titles = selectedLinkTitles.size ? [...selectedLinkTitles] : value ? [value.title] : [];
  if (titles.length === 0) return;

  const end = bodyInput.cursorOffset;
  bodyInput.setSelection(linkPickerStart, end);
  bodyInput.insertText(titles.map((title) => `[[${title}]]`).join(" "));
  selectedLinkTitles.clear();
  closeLinkPicker();
  markDirty();
}

function closeLinkPicker(): void {
  if (!linkPickerOpen) return;
  linkPickerOpen = false;
  linkPickerQuery = "";
  selectedLinkTitles.clear();
  if (bodyInput && current) current.body = bodyInput.plainText;
  bodyCursorOffset = bodyInput?.cursorOffset ?? 0;
  focusTarget = "body";
  renderApp();
}

function infoOptions(): SelectOption[] {
  if (!current) return [{ name: "No note selected", description: "", value: { type: "none" } }];
  const backlinks = findBacklinks(notes, current);
  return [
    { name: current.title, description: "current note", value: { type: "none" } },
    ...current.tags.map((tag) => ({ name: tag, description: "tag", value: { type: "tag", tag } })),
    ...(current.links.length
      ? current.links.map((link) => ({ name: `[[${link}]]`, description: "link", value: { type: "link", title: link } }))
      : [{ name: "No links", description: "", value: { type: "none" } }]),
    ...(backlinks.length
      ? backlinks.map((note) => ({ name: note.title, description: "backlink", value: { type: "note", id: note.id } }))
      : [{ name: "No backlinks", description: "", value: { type: "none" } }]),
    { name: current.updatedAt.slice(0, 19), description: "updated", value: { type: "none" } },
  ];
}

async function openInfoSelection(): Promise<void> {
  const option = infoSelect?.getSelectedOption();
  if (option) await handleInfoOption(option);
}

async function handleInfoOption(option: SelectOption): Promise<void> {
  const value = option.value as { type?: string; tag?: string; title?: string; id?: string };
  if (value.type === "tag" && value.tag) setSearch(value.tag);
  if (value.type === "note" && value.id) await openNoteById(value.id);
  if (value.type === "link" && value.title) await openLinkedNote(value.title);
}

async function openLinkedNote(title: string): Promise<void> {
  const found = notes.find((note) => note.title.toLowerCase() === title.toLowerCase());
  if (found) {
    await openNoteById(found.id);
    return;
  }
  if (dirty) await persistCurrent();
  current = await createNote(project, title);
  notes = [current, ...notes];
  index = buildSearchIndex(notes);
  refreshFilteredNotes();
  dirty = false;
  status = `Created linked note: ${title}`;
  renderApp();
}

function footerText(): string {
  return [
    "Ctrl+N New",
    "Ctrl+S Save",
    "Ctrl+F Search",
    "Ctrl+K Link",
    "Ctrl+L Notes",
    "Ctrl+E Editor",
    "Ctrl+D Delete",
    "Ctrl+Q Quit",
    status,
  ].filter(Boolean).join("  ");
}

function focus(target: FocusTarget): void {
  focusTarget = target;
  const map: Record<FocusTarget, { focus: () => void } | null> = {
    "project-list": projectSelect,
    "project-input": projectInput,
    search: searchInput,
    notes: notesSelect,
    tags: tagsSelect,
    title: titleInput,
    body: bodyInput,
  };
  map[target]?.focus();
}

function clickSelect(select: SelectRenderable | null, event: MouseEvent, action: () => unknown): void {
  if (!select || event.button !== MouseButton.LEFT) return;
  const offset = Number((select as unknown as { scrollOffset?: number }).scrollOffset ?? 0);
  const index = offset + Math.max(0, event.y - select.screenY);
  select.setSelectedIndex(index);
  void action();
  event.stopPropagation();
}

function scrollSelect(select: SelectRenderable | null, event: MouseEvent): void {
  if (!select) return;
  if (event.button === MouseButton.WHEEL_UP) select.moveUp(3);
  if (event.button === MouseButton.WHEEL_DOWN) select.moveDown(3);
  event.stopPropagation();
}

function clearRoot(): void {
  for (const child of [...renderer.root.getChildren()]) renderer.root.remove(child.id);
}

function quit(): void {
  renderer.destroy();
  process.exit(0);
}
