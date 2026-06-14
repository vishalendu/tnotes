import assert from "node:assert/strict";
import { access, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildSearchIndex,
  cleanProjectName,
  createNote,
  createProject,
  extractLinks,
  extractTags,
  listProjects,
  loadProjectNotes,
  rankLinkTitles,
  saveNote,
  searchNotes,
  type Note,
} from "./core.js";

const notes: Note[] = [
  note("1", "Roadmap", "Discuss #work and releases"),
  note("2", "Books", "Reading #personal [[Roadmap]]"),
];

test("cleans project names", () => {
  assert.equal(cleanProjectName(" Client Work! "), "Client-Work");
});

test("extracts tags and links", () => {
  assert.deepEqual(extractTags("a #work #project-alpha #work"), ["#project-alpha", "#work"]);
  assert.deepEqual(extractLinks("[[Roadmap]] and [[ Books ]]"), ["Books", "Roadmap"]);
});

test("searches by keyword and exact hashtag", () => {
  const index = buildSearchIndex(notes);
  assert.deepEqual(searchNotes(notes, index, "roadmap").map((n) => n.id), ["1", "2"]);
  assert.deepEqual(searchNotes(notes, index, "#work").map((n) => n.id), ["1"]);
  assert.deepEqual(searchNotes(notes, index, "#work releases").map((n) => n.id), ["1"]);
});

test("ranks link suggestions case-insensitively", () => {
  assert.deepEqual(rankLinkTitles(["Meeting Notes", "Roadmap", "Release Roadmap"], "road"), ["Roadmap", "Release Roadmap"]);
  assert.deepEqual(rankLinkTitles(["Meeting Notes", "Roadmap"], "NOTES"), ["Meeting Notes"]);
});

test("persists project notes as markdown files", async () => {
  const root = await mkdtemp(join(tmpdir(), "tnotes-"));
  const project = await createProject("Client Work", root);
  let saved = await createNote(project, "Roadmap", root);
  saved.body = "Ship [[MVP]] #work";
  saved = await saveNote(saved);

  assert.deepEqual(await listProjects(root), ["Client-Work"]);
  const loaded = await loadProjectNotes(project, root);
  assert.equal(loaded[0].title, "Roadmap");
  assert.deepEqual(loaded[0].tags, ["#work"]);
  assert.deepEqual(loaded[0].links, ["MVP"]);
});

test("renames note file when title changes", async () => {
  const root = await mkdtemp(join(tmpdir(), "tnotes-"));
  const project = await createProject("work", root);
  let saved = await createNote(project, "Untitled 1", root);
  const oldPath = saved.path;

  saved.title = "Release Plan";
  saved = await saveNote(saved);

  assert.match(saved.path, /release-plan\.md$/);
  await access(saved.path);
  await assert.rejects(access(oldPath));
});

function note(id: string, title: string, body: string): Note {
  return {
    id,
    project: "test",
    title,
    body,
    createdAt: "",
    updatedAt: "",
    path: "",
    tags: extractTags(body),
    links: extractLinks(body),
  };
}
