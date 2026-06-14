import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, basename } from "node:path";

export type Note = {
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

export type SearchIndex = {
  byKeyword: Map<string, Set<string>>;
  byTag: Map<string, Set<string>>;
};

const tagRegex = /(^|\s)#([A-Za-z0-9_-]+)/g;
const linkRegex = /\[\[([^\]]+)\]\]/g;

export function notesRoot(): string {
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "tnotes", "notes");
}

export function cleanProjectName(input: string): string {
  return input.trim().replace(/\s+/g, "-").replace(/[^A-Za-z0-9_-]/g, "");
}

export function slug(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "untitled";
}

export function extractTags(body: string): string[] {
  return [...new Set([...body.matchAll(tagRegex)].map((match) => `#${match[2]}`))].sort();
}

export function extractLinks(body: string): string[] {
  return [...new Set([...body.matchAll(linkRegex)].map((match) => match[1].trim()).filter(Boolean))].sort();
}

export function tokenize(input: string): string[] {
  return [...new Set(input.toLowerCase().match(/[a-z0-9_-]+/g) ?? [])];
}

export function buildSearchIndex(notes: Note[]): SearchIndex {
  const index: SearchIndex = { byKeyword: new Map(), byTag: new Map() };
  for (const note of notes) {
    for (const word of tokenize(`${note.title}\n${note.body}`)) addToIndex(index.byKeyword, word, note.id);
    for (const tag of note.tags) addToIndex(index.byTag, tag.toLowerCase(), note.id);
  }
  return index;
}

export function searchNotes(notes: Note[], index: SearchIndex, query: string): Note[] {
  const terms = query.trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return notes;

  let ids: Set<string> | null = null;
  for (const term of terms) {
    const matches = term.startsWith("#")
      ? index.byTag.get(term.toLowerCase()) ?? new Set<string>()
      : index.byKeyword.get(term.toLowerCase()) ?? new Set<string>();
    ids = ids === null ? new Set(matches) : intersect(ids, matches);
  }

  return notes.filter((note) => ids?.has(note.id));
}

export function rankLinkTitles(titles: string[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  return titles
    .filter((title) => !needle || title.toLowerCase().includes(needle))
    .sort((a, b) => {
      const aTitle = a.toLowerCase();
      const bTitle = b.toLowerCase();
      const aPrefix = needle && aTitle.startsWith(needle) ? 0 : 1;
      const bPrefix = needle && bTitle.startsWith(needle) ? 0 : 1;
      return aPrefix - bPrefix || aTitle.localeCompare(bTitle);
    });
}

export async function ensureRoot(root = notesRoot()): Promise<void> {
  await mkdir(root, { recursive: true });
}

export async function listProjects(root = notesRoot()): Promise<string[]> {
  await ensureRoot(root);
  const entries = await readdir(root, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

export async function createProject(name: string, root = notesRoot()): Promise<string> {
  const project = cleanProjectName(name);
  if (!project) throw new Error("Project name cannot be empty.");
  await mkdir(projectPath(project, root), { recursive: true });
  return project;
}

export function projectPath(project: string, root = notesRoot()): string {
  return join(root, project);
}

export async function loadProjectNotes(project: string, root = notesRoot()): Promise<Note[]> {
  await mkdir(projectPath(project, root), { recursive: true });
  const files = await readdir(projectPath(project, root));
  const notes = await Promise.all(
    files.filter((file) => file.endsWith(".md")).map((file) => readNote(join(projectPath(project, root), file), project)),
  );
  return notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveNote(note: Note): Promise<Note> {
  const now = new Date().toISOString();
  const safeTitle = note.title.trim() || "Untitled";
  const nextPath = titlePath(safeTitle, note.path);
  const next = {
    ...note,
    title: safeTitle,
    path: nextPath,
    updatedAt: now,
    tags: extractTags(note.body),
    links: extractLinks(note.body),
  };
  await mkdir(dirname(next.path), { recursive: true });
  await writeFile(next.path, serializeNote(next), "utf8");
  if (note.path !== next.path) await rm(note.path, { force: true });
  return next;
}

export async function createNote(project: string, title: string, root = notesRoot()): Promise<Note> {
  const now = new Date().toISOString();
  const safeTitle = title.trim() || "Untitled";
  const id = `${compactDate(now)}-${slug(safeTitle)}`;
  const path = uniqueNotePath(project, `${slug(safeTitle)}.md`, root);
  const note: Note = {
    id,
    project,
    title: safeTitle,
    body: "",
    createdAt: now,
    updatedAt: now,
    path,
    tags: [],
    links: [],
  };
  return saveNote(note);
}

export async function deleteNote(note: Note): Promise<void> {
  await rm(note.path, { force: true });
}

export function findBacklinks(notes: Note[], current: Note): Note[] {
  const title = current.title.toLowerCase();
  return notes.filter((note) => note.id !== current.id && note.links.some((link) => link.toLowerCase() === title));
}

async function readNote(path: string, project: string): Promise<Note> {
  const text = await readFile(path, "utf8");
  const { meta, body } = parseFrontMatter(text);
  const title = meta.title || slug(path).replace(/\.md$/, "");
  return {
    id: meta.id || slug(`${meta.created_at || ""}-${title}`),
    project,
    title,
    body,
    createdAt: meta.created_at || new Date().toISOString(),
    updatedAt: meta.updated_at || meta.created_at || new Date().toISOString(),
    path,
    tags: extractTags(body),
    links: extractLinks(body),
  };
}

function parseFrontMatter(text: string): { meta: Record<string, string>; body: string } {
  if (!text.startsWith("---\n")) return { meta: {}, body: text };
  const end = text.indexOf("\n---\n", 4);
  if (end === -1) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of text.slice(4, end).split("\n")) {
    const match = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (match) meta[match[1]] = match[2];
  }
  return { meta, body: text.slice(end + 5) };
}

function serializeNote(note: Note): string {
  return `---\nid: ${note.id}\ntitle: ${note.title}\ncreated_at: ${note.createdAt}\nupdated_at: ${note.updatedAt}\n---\n\n${note.body}`;
}

function addToIndex(index: Map<string, Set<string>>, key: string, id: string): void {
  const set = index.get(key) ?? new Set<string>();
  set.add(id);
  index.set(key, set);
}

function intersect(a: Set<string>, b: Set<string>): Set<string> {
  return new Set([...a].filter((value) => b.has(value)));
}

function compactDate(date: string): string {
  return date.replace(/\D/g, "").slice(0, 14);
}

function uniqueNotePath(project: string, file: string, root: string): string {
  const dir = projectPath(project, root);
  const ext = ".md";
  const base = file.endsWith(ext) ? file.slice(0, -ext.length) : file;
  let candidate = join(dir, `${base}${ext}`);
  let i = 2;
  while (existsSync(candidate)) candidate = join(dir, `${base}-${i++}${ext}`);
  return candidate;
}

function titlePath(title: string, currentPath: string): string {
  const dir = dirname(currentPath);
  const wantedName = `${slug(title)}.md`;
  if (basename(currentPath) === wantedName) return currentPath;

  let candidate = join(dir, wantedName);
  let i = 2;
  while (existsSync(candidate) && candidate !== currentPath) {
    candidate = join(dir, `${slug(title)}-${i++}.md`);
  }
  return candidate;
}
