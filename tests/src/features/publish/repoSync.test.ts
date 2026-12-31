// Pins the repository sync: a push carries what was edited here and nothing
// else, a fetch brings what the branch gained, neither forgets what the other
// side did, and the demo is never taken for the record. GitHub is a branch held
// in memory, answering the endpoints the panel's client speaks to, and its files
// are laid out by hand, the way a person writes them and the panel would not.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installLocalStorageMock } from "@/shared/testing/localStorageMock";
import { adoptRemote, fetchLatest, isLost, loadRepoState, planFirstPush, planSync, pushLocal } from "@/features/publish/repoSync";
import { ContentService, loadInitialData, type AnyContentItem, type ContentType } from "@/entities/record";
import { currentOrdering, currentSite, loadStoredPalette, saveStoredOrdering } from "@/entities/site";
import { gitBlobSha } from "@/shared/api";

const CONFIG = { owner: "o", repo: "r", branch: "main", token: "t" };

const LANTERN = "src/content/projects/lantern.md";
const COMPASS = "src/content/projects/compass.md";
const POST = "src/content/blog/first-light.md";
const NOTE = "src/content/garden/tides.md";
const ORDERING = "src/content/settings/ordering.json";
const PALETTE = "src/content/settings/palette.json";
const SITE = "src/content/settings/site.json";
const STRAY = "src/content/README.txt";

const HAND_WRITTEN: Record<string, string> = {
  [LANTERN]: `---
# The one the harbor asks about.
year: "2024"
title: 'The Lantern: A "Field" Guide'
role: Keeper
tags: [Light, "2024"]
---
Burns all night.
`,
  [COMPASS]: "---\ntitle: Compass\nyear: '2023'\n---\n\nPoints north.\n",
  [POST]: '---\ntitle: First light\ndate: "2026-02-10"\n---\n\nIt began at dawn.\n',
  [NOTE]: "---\ntitle: Tides\ntype: Evergreen\ndate: 2024-03-15\n---\n\nTwice a day.\n",
  [SITE]: '{ "author": "Wren", "name": "HARBOR", "title": "Harbor", "description": "A record.", "url": "" }',
  [PALETTE]: '{"light":{"background":"#fff"},"dark":{"background":"#000"},"basedOn":"custom"}',
  "src/content/settings/profile.md": '---\n# Who\nname: Wren\nrole: "Keeper"\nskills: |\n  Sea: ropes\n---\n\nKeeps the light.\n',
  [STRAY]: "Not the panel's business.\n",
};

type Sent = Record<string, unknown>;
type Tree = { files: Map<string, string>; paths: string[] };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** The branch the panel is connected to: its files, the commits it took, and the reads it is told to refuse. */
class Branch {
  files = new Map(Object.entries(HAND_WRITTEN));
  commits: string[][] = [];
  refused: (path: string) => boolean = () => false;
  private tree: Tree = { files: this.files, paths: [] };

  /** Another hand's commit, made on the branch and not in the panel. */
  write(path: string, text: string | null) {
    if (text === null) this.files.delete(path);
    else this.files.set(path, text);
  }

  // What each endpoint answers, a blob found by the hash git gives its bytes.
  private endpoints: [RegExp, (asked: string, sent: Sent) => Response | Promise<Response>][] = [
    [/^branches\/main$/, () => reply({ commit: { sha: "head", commit: { tree: { sha: "tree" } } } })],
    [/^git\/trees\/tree\?recursive=1$/, async () => {
      const entries = [...this.files].map(async ([path, text]) => ({ path, type: "blob", sha: await gitBlobSha(text) }));
      return reply({ tree: await Promise.all(entries), truncated: false });
    }],
    [/^git\/blobs\/(.+)$/, async (sha) => {
      for (const [path, text] of this.files) {
        if ((await gitBlobSha(text)) !== sha) continue;
        return this.refused(path) ? reply({ message: "planted" }, 502) : reply({ encoding: "base64", content: Buffer.from(text).toString("base64") });
      }
      return reply({ message: "no such blob" }, 404);
    }],
    [/^git\/trees$/, (_, { tree }) => {
      const items = tree as { path: string; content?: string; sha?: null }[];
      const files = new Map(this.files);
      for (const { path, content } of items) {
        if (content === undefined) files.delete(path);
        else files.set(path, content);
      }
      this.tree = { files, paths: items.map(({ path }) => path).sort() };
      return reply({ sha: "new-tree" });
    }],
    [/^git\/commits$/, () => reply({ sha: "new-commit" })],
    [/^git\/refs\/heads\/main$/, () => {
      this.files = this.tree.files;
      this.commits.push(this.tree.paths);
      return reply({});
    }],
  ];

  answer = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const asked = String(url).replace("https://api.github.com/repos/o/r/", "");
    const sent = init?.body ? (JSON.parse(String(init.body)) as Sent) : {};
    for (const [endpoint, answer] of this.endpoints) {
      const match = asked.match(endpoint);
      if (match) return answer(match[1], sent);
    }
    throw new Error(`the panel asked for ${asked}, which this branch does not answer`);
  };
}

let branch: Branch;
// The page's style tag for the palette, which a pull writes at once.
let tag: { textContent: string };

beforeEach(() => {
  installLocalStorageMock();
  branch = new Branch();
  vi.stubGlobal("fetch", branch.answer);
  tag = { textContent: "" };
  vi.stubGlobal("document", Object.assign(new EventTarget(), { getElementById: () => tag, querySelector: () => null }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const changesOf = async () => {
  const { localChanges, localDeletions, remoteChanges, conflicts } = await planSync(CONFIG);
  return { localChanges, localDeletions, remoteChanges, conflicts: conflicts.map((c) => c.path) };
};
const NOTHING = { localChanges: [], localDeletions: [], remoteChanges: [], conflicts: [] };

const items = (type: ContentType) => ContentService.getAll(type) as unknown as Record<string, unknown>[];
const editItem = (type: ContentType, slug: string, change: Record<string, unknown>) =>
  ContentService.save(type, items(type).map((item) => (item.slug === slug ? { ...item, ...change } : item)) as unknown as AnyContentItem[]);
const push = async (answers = {}) => pushLocal(CONFIG, await planSync(CONFIG), answers, "Update content");

describe("a first pull", () => {
  it("makes the branch's files the whole record", async () => {
    expect(await adoptRemote(CONFIG)).toEqual({ applied: 7 });
    expect(tag.textContent).toContain("#fff");
    expect(items("projects").map((p) => p.title).sort()).toEqual(["Compass", 'The Lantern: A "Field" Guide']);
    expect(items("books")).toEqual([]);
    expect(items("posts")[0]).toMatchObject({ title: "Tides", postType: "Evergreen", date: "2024-03-15" });
    expect(currentSite().name).toBe("HARBOR");
    expect(ContentService.getSettings()).toMatchObject({ name: "Wren", skills: "Sea: ropes\n" });
  });

  it("tells how many files it has read after each one, and of how many", async () => {
    const told: string[] = [];
    await adoptRemote(CONFIG, (read, total) => told.push(`${read} of ${total}`));
    expect(told).toEqual(["1 of 7", "2 of 7", "3 of 7", "4 of 7", "5 of 7", "6 of 7", "7 of 7"]);
  });

  it("leaves nothing to push while nobody has edited, however the files are laid out", async () => {
    await adoptRemote(CONFIG);
    expect(await changesOf()).toEqual(NOTHING);
  });

  it("leaves the record as it was when one file cannot be read", async () => {
    const before = { projects: items("projects"), site: currentSite() };
    branch.refused = (path) => path.endsWith("profile.md");
    await expect(adoptRemote(CONFIG)).rejects.toThrow("GitHub error 502");
    expect({ projects: items("projects"), site: currentSite() }).toEqual(before);
    expect(loadRepoState()).toBeNull();
  });

  it.each([
    [POST, '---\ntitle: "First "light""\n---\n', "block mapping"],
    [SITE, '{ "name": "HARBOR" }', "it needs name, title, description, author, url"],
    [SITE, "{ name: HARBOR }", "JSON"],
    [PALETTE, '{ "light": { "background": "#fff" } }', "it needs a light and a dark palette"],
  ])("names %s when it cannot be read, says why, and keeps none of the others", async (path, text, why) => {
    const before = { projects: items("projects"), site: currentSite() };
    branch.write(path, text);
    const refusal = await adoptRemote(CONFIG).catch((e: Error) => e.message);
    expect(refusal).toContain(path);
    expect(refusal).toContain(why);
    expect({ projects: items("projects"), site: currentSite() }).toEqual(before);
  });
});

describe("a push", () => {
  beforeEach(() => adoptRemote(CONFIG));

  it("carries the one file that was edited and leaves every other as its author wrote it", async () => {
    editItem("projects", "compass", { role: "Navigator" });
    expect(await changesOf()).toEqual({ ...NOTHING, localChanges: [COMPASS] });
    await push();
    expect(branch.commits).toEqual([[COMPASS]]);
    expect(branch.files.get(COMPASS)).toContain("role: Navigator");
    expect(branch.files.get(LANTERN)).toBe(HAND_WRITTEN[LANTERN]);
    expect(await changesOf()).toEqual(NOTHING);
  });

  it("removes the file of an entry that was deleted here", async () => {
    ContentService.save("blog", []);
    await push();
    expect(branch.commits).toEqual([[POST]]);
    expect(branch.files.has(POST)).toBe(false);
    expect(await changesOf()).toEqual(NOTHING);
    // Another hand puts the file back, which is the branch's change to bring here and no deletion to repeat.
    branch.write(POST, HAND_WRITTEN[POST]);
    expect(await changesOf()).toEqual({ ...NOTHING, remoteChanges: [POST] });
  });

  it("leaves a change the branch gained for the next fetch and never reverts it", async () => {
    const theirs = HAND_WRITTEN[POST].replace("at dawn", "at dusk");
    branch.write(POST, theirs);
    editItem("projects", "compass", { role: "Navigator" });
    await push();
    expect(branch.commits).toEqual([[COMPASS]]);
    expect(await changesOf()).toEqual({ ...NOTHING, remoteChanges: [POST] });
    await push();
    expect(branch.files.get(POST)).toBe(theirs);
  });

  it("never touches a file the panel does not model", async () => {
    ContentService.save("projects", []);
    await push();
    expect(branch.files.get(STRAY)).toBe(HAND_WRITTEN[STRAY]);
  });
});

describe("a fetch", () => {
  beforeEach(() => adoptRemote(CONFIG));
  const fetchAll = async (answers = {}) => fetchLatest(CONFIG, await planSync(CONFIG), answers);

  it("brings a changed, a new and a removed file, and leaves nothing to push", async () => {
    branch.write(LANTERN, HAND_WRITTEN[LANTERN].replace("Keeper", "Maker"));
    branch.write(COMPASS, null);
    branch.write("src/content/projects/sextant.md", "---\ntitle: Sextant\n---\n\nNew.\n");
    expect(await fetchAll()).toMatchObject({ applied: 3 });
    expect(items("projects").map((p) => [p.slug, p.role]).sort()).toEqual([["lantern", "Maker"], ["sextant", undefined]]);
    expect(await changesOf()).toEqual(NOTHING);
  });

  it("keeps an edit made here for the next push", async () => {
    editItem("projects", "compass", { role: "Navigator" });
    branch.write(POST, HAND_WRITTEN[POST].replace("at dawn", "at dusk"));
    await fetchAll();
    expect(await changesOf()).toEqual({ ...NOTHING, localChanges: [COMPASS] });
  });

  it("asks where both sides changed one file, and holds to each answer", async () => {
    editItem("projects", "compass", { role: "Navigator" });
    editItem("projects", "lantern", { role: "Smith" });
    branch.write(COMPASS, HAND_WRITTEN[COMPASS].replace("Points north", "Points south"));
    branch.write(LANTERN, HAND_WRITTEN[LANTERN].replace("Keeper", "Maker"));
    expect((await changesOf()).conflicts.sort()).toEqual([COMPASS, LANTERN]);
    await fetchAll({ [COMPASS]: "mine", [LANTERN]: "theirs" });
    expect(items("projects").map((p) => [p.slug, p.role]).sort()).toEqual([["compass", "Navigator"], ["lantern", "Maker"]]);
    expect(await changesOf()).toEqual({ ...NOTHING, localChanges: [COMPASS] });
  });

  it("answers a conflict inside a push the same way", async () => {
    editItem("projects", "compass", { role: "Navigator" });
    editItem("projects", "lantern", { role: "Smith" });
    branch.write(COMPASS, HAND_WRITTEN[COMPASS].replace("Points north", "Points south"));
    branch.write(LANTERN, HAND_WRITTEN[LANTERN].replace("Keeper", "Maker"));
    await push({ [COMPASS]: "mine", [LANTERN]: "theirs" });
    expect(branch.commits).toEqual([[COMPASS]]);
    expect(items("projects").find((p) => p.slug === "lantern")?.role).toBe("Maker");
    expect(await changesOf()).toEqual(NOTHING);
  });

  const deleteItem = (slug: string) =>
    ContentService.save("projects", items("projects").filter((p) => p.slug !== slug) as unknown as AnyContentItem[]);

  it.each([
    ["mine", undefined, [COMPASS]],
    ["theirs", "south", []],
  ])("holds to %s where a file was deleted here and edited there", async (answer, kept, deletions) => {
    deleteItem("compass");
    branch.write(COMPASS, HAND_WRITTEN[COMPASS].replace("Points north", "Points south"));
    expect((await planSync(CONFIG)).conflicts).toEqual([{ path: COMPASS, kind: "local-delete" }]);
    await fetchAll({ [COMPASS]: answer });
    const compass = items("projects").find((p) => p.slug === "compass");
    if (kept) expect(compass?.body).toContain(kept);
    else expect(compass).toBeUndefined();
    expect(await changesOf()).toEqual({ ...NOTHING, localDeletions: deletions });
  });

  it.each([
    ["mine", "Navigator", [COMPASS]],
    ["theirs", undefined, []],
  ])("holds to %s where a file was edited here and deleted there", async (answer, role, changes) => {
    editItem("projects", "compass", { role: "Navigator" });
    branch.write(COMPASS, null);
    expect((await planSync(CONFIG)).conflicts).toEqual([{ path: COMPASS, kind: "remote-delete" }]);
    await fetchAll({ [COMPASS]: answer });
    expect(items("projects").find((p) => p.slug === "compass")?.role).toBe(role);
    expect(await changesOf()).toEqual({ ...NOTHING, localChanges: changes });
  });

  it("brings back a file both sides had deleted, once the branch holds it again", async () => {
    deleteItem("compass");
    branch.write(COMPASS, null);
    await push();
    branch.write(COMPASS, HAND_WRITTEN[COMPASS]);
    expect(await changesOf()).toEqual({ ...NOTHING, remoteChanges: [COMPASS] });
  });

  it("takes the same change made on both sides for agreement", async () => {
    editItem("projects", "compass", { role: "Navigator" });
    const { local } = await planSync(CONFIG);
    branch.write(COMPASS, local[COMPASS].content);
    await fetchAll();
    branch.write(COMPASS, HAND_WRITTEN[COMPASS]);
    expect(await changesOf()).toEqual({ ...NOTHING, remoteChanges: [COMPASS] });
  });
});

describe("the section ordering", () => {
  it("reads as the default everywhere when the branch holds none, and adds no file", async () => {
    await adoptRemote(CONFIG);
    expect(currentOrdering()).toEqual({});
    expect(await changesOf()).toEqual(NOTHING);
  });

  it("comes with a pull and goes with a push", async () => {
    branch.write(ORDERING, '{"projects": "chronological"}');
    await adoptRemote(CONFIG);
    expect(currentOrdering()).toEqual({ projects: "chronological" });
    expect(await changesOf()).toEqual(NOTHING);
    saveStoredOrdering({ projects: "alphabetical" });
    await push();
    expect(branch.commits).toEqual([[ORDERING]]);
    expect(JSON.parse(branch.files.get(ORDERING)!)).toEqual({ projects: "alphabetical" });
    branch.write(ORDERING, null);
    await fetchLatest(CONFIG, await planSync(CONFIG), {});
    expect(currentOrdering()).toEqual({});
  });
});

describe("a first push", () => {
  it("sends only what the branch does not already say, and removes what the record lacks", async () => {
    await adoptRemote(CONFIG);
    localStorage.removeItem("os_repo_state");
    editItem("projects", "compass", { role: "Navigator" });
    ContentService.save("blog", []);
    const plan = await planFirstPush(CONFIG);
    expect({ ...plan, conflicts: plan.conflicts.length }).toMatchObject({
      localChanges: [COMPASS], localDeletions: [POST], remoteChanges: [], conflicts: 0,
    });
  });

  it("replaces a file no parser can read instead of stopping at it", async () => {
    await adoptRemote(CONFIG);
    localStorage.removeItem("os_repo_state");
    branch.write(POST, '---\ntitle: "First "light""\n---\n');
    expect((await planFirstPush(CONFIG)).localChanges).toEqual([POST]);
  });
});

// Where this browser holds no readable copy of a section the panel shows the demo's, which is nobody's edit.
describe("a section this browser holds no readable copy of", () => {
  const ways: [string, () => void][] = [
    ["is gone", () => localStorage.removeItem("os_content_projects")],
    ["is refused", () => localStorage.setItem("os_content_projects", JSON.stringify([{ id: 1, title: "Names no collection" }]))],
  ];
  const slugs = (type: ContentType) => items(type).map(({ slug }) => slug).sort();
  const allOfBranch = () => {
    expect(slugs("projects")).toEqual(["compass", "lantern"]);
    expect(slugs("blog")).toEqual(["first-light"]);
    expect(currentSite().name).toBe("HARBOR");
  };

  it.each(ways)("is neither sent nor deleted by a push when its copy %s, and comes back whole", async (_, lose) => {
    await adoptRemote(CONFIG);
    lose();
    expect(items("projects")).toEqual(loadInitialData("projects"));
    editItem("posts", "tides", { title: "High tides" });
    expect(await planSync(CONFIG)).toMatchObject({ ...NOTHING, localChanges: [NOTE], lost: ["projects"] });
    await push();
    expect(branch.commits).toEqual([[NOTE]]);
    allOfBranch();
    expect(await changesOf()).toEqual(NOTHING);
  });

  it.each(ways)("comes back whole with a fetch when its copy %s, beside an edit made elsewhere", async (_, lose) => {
    await adoptRemote(CONFIG);
    lose();
    editItem("posts", "tides", { title: "High tides" });
    await fetchLatest(CONFIG, await planSync(CONFIG), {});
    allOfBranch();
    expect(await changesOf()).toEqual({ ...NOTHING, localChanges: [NOTE] });
  });

  it.each([
    ["os_settings", () => ContentService.getSettings().name, "Wren"],
    ["os_site", () => currentSite().name, "HARBOR"],
    ["os_palette", () => loadStoredPalette()?.light.background, "#fff"],
    ["os_ordering", () => currentOrdering(), {}],
  ])("is neither sent nor deleted when it is the settings file kept in %s", async (key, read, expected) => {
    await adoptRemote(CONFIG);
    localStorage.removeItem(key);
    await push();
    expect(branch.commits).toEqual([]);
    expect(read()).toEqual(expected);
    expect(await changesOf()).toEqual(NOTHING);
  });

  it("is brought by a first push instead of being pushed, so a browser that edited nothing sends nothing", async () => {
    await pushLocal(CONFIG, await planFirstPush(CONFIG), {}, "First push");
    expect(branch.commits).toEqual([]);
    allOfBranch();
    expect(await changesOf()).toEqual(NOTHING);
  });

  it("leaves a first push to what was edited here", async () => {
    ContentService.save("blog", [{ id: "x", slug: "dawn", type: "blog", title: "Dawn", date: "2026-03-01", body: "" } as unknown as AnyContentItem]);
    await pushLocal(CONFIG, await planFirstPush(CONFIG), {}, "First push");
    expect(branch.commits).toEqual([["src/content/blog/dawn.md", POST]]);
    expect(slugs("projects")).toEqual(["compass", "lantern"]);
    expect(await changesOf()).toEqual(NOTHING);
  });

  it("is lost once the two sides have synced, until a sync brings it back", async () => {
    expect(isLost("projects")).toBe(false);
    await adoptRemote(CONFIG);
    expect(isLost("projects")).toBe(false);
    localStorage.removeItem("os_content_projects");
    expect(isLost("projects")).toBe(true);
    expect(isLost("blog")).toBe(false);
    await fetchLatest(CONFIG, await planSync(CONFIG), {});
    expect(isLost("projects")).toBe(false);
  });

  it("is no loss where the branch never held the file either, and the demo's is not sent for it", async () => {
    branch.write(PALETTE, null);
    await adoptRemote(CONFIG);
    expect(isLost("settings/palette.json")).toBe(false);
    expect(await changesOf()).toEqual(NOTHING);
  });
});

describe("a connection saved before the panel kept its own side", () => {
  it("starts over with a first sync, since it cannot tell an edit from a layout", () => {
    const old = { headSha: "head", files: { [LANTERN]: "any" }, fetchedAt: "2026-12-31T22:16:00.000Z" };
    localStorage.setItem("os_repo_state", JSON.stringify(old));
    expect(loadRepoState()).toBeNull();
  });
});
