// Sync between the panel's localStorage record and the connected VITA repo,
// with git as the backend. The model is a plain three-way merge per file:
// the serialized local record is ours, the branch head is theirs, and each is
// measured against what that same side held when the two last agreed, because
// a file a person laid out and the panel's own writing of it say one thing in
// different bytes. Files only one side touched sync silently; files both sides
// touched become explicit conflicts the owner resolves per file (keep mine or
// take theirs). A section this browser holds no readable copy of has no say,
// since the demo stands in for it here. Nothing here ever force-pushes.

import frontMatter from "front-matter";
import {
  commitFiles,
  getBlobText,
  getHead,
  getTreeFiles,
  gitBlobSha,
  type RemoteHead,
  type RepoConfig,
} from "@/shared/api";
import { buildContentEntries, TYPE_DIRS } from "./bundle";
import { ContentService, RecordContractError, markdownFileName, toMarkdownFile, type AnyContentItem, type UserSettings } from "@/entities/record";
import { PORTFOLIO_CONTENT_TYPES, type PortfolioContentType } from "./contract";
import {
  SITE_KEYS,
  applyPalette,
  isSiteIdentity,
  loadStoredOrdering,
  loadStoredPalette,
  loadStoredSite,
  saveStoredOrdering,
  saveStoredPalette,
  saveStoredSite,
  toOrderingSeedFileJson,
  toPaletteSeedFileJson,
  toSiteSeedFileJson,
  type OrderingConfig,
  type StoredPalette,
} from "@/entities/site";
import { safeSetItem } from "@/shared/lib";

const CONFIG_KEY = "os_repo_config";
const STATE_KEY = "os_repo_state";
const CONTENT_PREFIX = "src/content/";

/** What each side held when the two last agreed, which is the base of the next three-way merge. */
export interface RepoState {
  headSha: string;
  /** path → the branch's blob sha. */
  files: Record<string, string>;
  /** path → the sha of the same file in this panel's own writing. */
  own: Record<string, string>;
  fetchedAt: string;
}

/** One file both sides changed since the recorded base. */
export interface Conflict {
  path: string;
  /** How the two sides diverged; "edit" is the plain both-changed case. */
  kind: "edit" | "local-delete" | "remote-delete";
}

/** How a conflict is settled: keep what is here, or take what the branch has. */
export type Resolution = "mine" | "theirs";

/** Told after each file a sync has read, with how many there are to read. */
export type OnRead = (read: number, total: number) => void;

/** What a sync would do: the silent changes, and the conflicts needing a choice. */
export interface SyncPlan {
  head: RemoteHead;
  remote: Record<string, string>;
  local: Record<string, { content: string; sha: string }>;
  base: Pick<RepoState, "files" | "own">;
  conflicts: Conflict[];
  /** Sections this browser holds no readable copy of. Any sync brings each of them back whole. */
  lost: string[];
  /** Paths the remote side settles (fetch applies them; push leaves them). */
  remoteChanges: string[];
  /** Local changes and deletions a push would commit. */
  localChanges: string[];
  localDeletions: string[];
}

// --- config + state ---------------------------------------------------------

/**
 * Reads the stored repository connection, token included.
 *
 * @returns The connection, or null when none is saved. The token lives only in
 *   this browser and never leaves it except as a request header.
 */
export function loadRepoConfig(): RepoConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw) as RepoConfig;
    return cfg.owner && cfg.repo && cfg.branch && cfg.token ? cfg : null;
  } catch {
    return null;
  }
}

/**
 * Stores a repository connection for this browser.
 *
  * @param cfg - The repository coordinates and the token to authorize with.
 *
 * @returns Nothing.
 */
export function saveRepoConfig(cfg: RepoConfig): void {
  safeSetItem(CONFIG_KEY, JSON.stringify(cfg));
}

/**
 * Forgets the repository connection and everything remembered about its state.
 *
 * @returns Nothing.
 */
export function clearRepoConnection(): void {
  localStorage.removeItem(CONFIG_KEY);
  localStorage.removeItem(STATE_KEY);
}

/**
 * Reads the recorded base state of the connected repository.
 *
 * @returns The last seen state, or null before any fetch or push, which is what
 *   makes the first sync a direction the owner has to choose. A state that
 *   lacks this panel's own side cannot tell an edit from a layout, so it reads
 *   as none.
 */
export function loadRepoState(): RepoState | null {
  try {
    const state = JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as RepoState | null;
    return state?.files && state.own ? state : null;
  } catch {
    return null;
  }
}

function saveRepoState(head: RemoteHead, base: SyncPlan["base"]): void {
  const state: RepoState = { headSha: head.commitSha, ...base, fetchedAt: new Date().toISOString() };
  safeSetItem(STATE_KEY, JSON.stringify(state));
}

// --- validation --------------------------------------------------------------

/** A connectable repo must actually be a VITA: the identity seed and the
 *  profile are the two files no VITA deployment can exist without. */
export async function validateVitaRepo(cfg: RepoConfig): Promise<void> {
  const head = await getHead(cfg);
  const files = await getTreeFiles(cfg, head.treeSha, CONTENT_PREFIX);
  const paths = new Set(files.map((f) => f.path));
  if (!paths.has("src/content/settings/site.json") || !paths.has("src/content/settings/profile.md")) {
    throw new Error(
      "That repository is not a set-up VITA: it must carry src/content/settings/site.json and profile.md. Point the panel at a repo created from the VITA template."
    );
  }
}

// --- planning ----------------------------------------------------------------

/** Only files the panel models take part in sync. A stray file under
 *  src/content (a note, an image) is invisible here, which above all means a
 *  push can never delete it. */
function isModeledPath(path: string): boolean {
  return SETTINGS_FILES.has(path) || typeForPath(path) !== null;
}

async function readBranch(cfg: RepoConfig): Promise<Pick<SyncPlan, "head" | "remote">> {
  const head = await getHead(cfg);
  const files = await getTreeFiles(cfg, head.treeSha, CONTENT_PREFIX);
  return { head, remote: Object.fromEntries(files.filter((f) => isModeledPath(f.path)).map((f) => [f.path, f.sha])) };
}

async function readRecord(): Promise<SyncPlan["local"]> {
  const local: SyncPlan["local"] = {};
  for (const { path, content } of buildContentEntries()) {
    local[path] = { content, sha: await gitBlobSha(content) };
  }
  return local;
}

/** Compute the three-way picture. Shared by fetch and push; only which side
 *  of it gets applied differs. */
export async function planSync(cfg: RepoConfig): Promise<SyncPlan> {
  return compare(await readBranch(cfg), loadRepoState() ?? { files: {}, own: {} });
}

/** The very first sync with this record as the source. The branch counts as
 *  agreed history and is read whole, so a file that already says what the
 *  record says stays as its author laid it out. */
export async function planFirstPush(cfg: RepoConfig, onRead?: OnRead): Promise<SyncPlan> {
  const { head, remote } = await readBranch(cfg);
  const own: Record<string, string> = {};
  for (const [path, text] of await readFiles(cfg, remote, wholeOf(remote), onRead)) {
    const writing = ownWritingOf(path, text);
    if (writing !== undefined) own[path] = await gitBlobSha(writing);
  }
  return compare({ head, remote }, { files: remote, own });
}

// A section without a copy here takes no part. What the demo holds in its place is nobody's edit, and what it lacks
// nobody deleted.
async function compare({ head, remote }: Pick<SyncPlan, "head" | "remote">, base: SyncPlan["base"]): Promise<SyncPlan> {
  const lost = lostSections({ ...base.files, ...remote });
  const local = without(await readRecord(), unheldSections());
  return { head, remote, local, base, lost, ...classifyPaths(without(remote, lost), local, base) };
}

/** Sort each known path by which side moved it since the two last agreed. */
function classifyPaths(
  remote: SyncPlan["remote"],
  local: SyncPlan["local"],
  base: SyncPlan["base"]
): Pick<SyncPlan, "conflicts" | "remoteChanges" | "localChanges" | "localDeletions"> {
  const conflicts: Conflict[] = [];
  const remoteChanges: string[] = [];
  const localChanges: string[] = [];
  const localDeletions: string[] = [];

  for (const path of pathsOf(remote, local, base)) {
    const r = remote[path];
    const l = local[path]?.sha;
    if (l === r) continue; // agreement, whatever the history
    const localMoved = l !== base.own[path];
    const remoteMoved = r !== base.files[path];
    if (localMoved && remoteMoved) conflicts.push({ path, kind: conflictKind(l, r) });
    else if (remoteMoved) remoteChanges.push(path);
    else if (localMoved) (l ? localChanges : localDeletions).push(path);
    // Neither moved: the two say one thing in different bytes.
  }

  return { conflicts, remoteChanges, localChanges, localDeletions };
}

const pathsOf = (remote: SyncPlan["remote"], local: SyncPlan["local"], base: SyncPlan["base"]): Set<string> =>
  new Set([remote, local, base.files, base.own].flatMap((side) => Object.keys(side)));

function conflictKind(l: string | undefined, r: string | undefined): Conflict["kind"] {
  return !l ? "local-delete" : !r ? "remote-delete" : "edit";
}

// --- what this browser holds ---------------------------------------------------

// The sections this browser holds no readable copy of, each named by its folder or its file under src/content.
const unheldSections = (): string[] => [
  ...PORTFOLIO_CONTENT_TYPES.filter((type) => !ContentService.holds(type)).map((type) => TYPE_DIRS[type]),
  ...[...SETTINGS_FILES].filter(([, { held }]) => !held()).map(([path]) => path.slice(CONTENT_PREFIX.length)),
];

// Those of them a sync can bring, which leaves out a settings file the branch never held.
function lostSections(files: Record<string, string>): string[] {
  const brought = [...Object.values(TYPE_DIRS), ...wholeOf(files).map((path) => path.slice(CONTENT_PREFIX.length))];
  return unheldSections().filter((section) => brought.includes(section));
}

/**
 * Tells whether a synced browser has lost its copy of a section, so that the
 * demo is all the panel could show of it.
 *
 * @param section - The folder or the settings file, as named under src/content.
 *
 * @returns False before a first sync, when the demo is where the owner starts.
 */
export function isLost(section: string): boolean {
  const state = loadRepoState();
  return state !== null && lostSections(state.files).includes(section);
}

const isWithin = (path: string, sections: string[]): boolean =>
  sections.some((section) => path === `${CONTENT_PREFIX}${section}` || path.startsWith(`${CONTENT_PREFIX}${section}/`));

const without = <T>(side: Record<string, T>, sections: string[]): Record<string, T> =>
  Object.fromEntries(Object.entries(side).filter(([path]) => !isWithin(path, sections)));

const filesOfLost = ({ remote, lost }: SyncPlan): string[] => wholeOf(remote).filter((path) => isWithin(path, lost));

const collectionsOfLost = ({ lost }: SyncPlan): PortfolioContentType[] =>
  PORTFOLIO_CONTENT_TYPES.filter((type) => lost.includes(TYPE_DIRS[type]));

// --- reading the remote side ---------------------------------------------------

function typeForPath(path: string): PortfolioContentType | null {
  const rel = path.slice(CONTENT_PREFIX.length);
  for (const type of PORTFOLIO_CONTENT_TYPES) {
    const dir = TYPE_DIRS[type];
    if (rel.startsWith(`${dir}/`) && !rel.slice(dir.length + 1).includes("/") && rel.endsWith(".md")) {
      return type;
    }
  }
  return null;
}

// The frontmatter and body of one file off the branch, a broken one named so its author can find it.
function readFrontmatter(path: string, text: string) {
  try {
    const { attributes, body } = frontMatter<Record<string, unknown>>(text);
    // YAML reads an unquoted day as a moment, and the record keeps the day.
    const days = Object.entries(attributes).map(([key, value]) => [key, value instanceof Date ? value.toISOString().slice(0, 10) : value]);
    return { attributes: Object.fromEntries(days) as Record<string, unknown>, body: body.replace(/\n$/, "") };
  } catch (e) {
    throw new RecordContractError(path, e instanceof Error ? e.message : String(e));
  }
}

/** Mirror of the site loader's frontmatter mapping, so fetched files become
 *  the same items the seed would have produced. */
function parseSeedFile(type: PortfolioContentType, path: string, text: string): AnyContentItem {
  const { attributes, body } = readFrontmatter(path, text);
  const slug = path.split("/").pop()!.replace(/\.md$/, "");
  return {
    id: attributes.id || slug,
    slug,
    title: attributes.title || attributes.city || attributes.name || "Untitled",
    ...attributes,
    type,
    tags: Array.isArray(attributes.tags) ? attributes.tags : [],
    body,
    postType: type === "posts" ? attributes.type : undefined,
    updateType: type === "updates" ? attributes.updateType || "note" : undefined,
  } as unknown as AnyContentItem;
}

// Parses one JSON seed, a broken or incomplete one named so its author can find it.
function readJson<T>(path: string, text: string, needs: string, holds: (value: unknown) => value is T): T {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    throw new RecordContractError(path, e instanceof Error ? e.message : String(e));
  }
  if (!holds(value)) throw new RecordContractError(path, needs);
  return value;
}

const isPalette = (value: unknown): value is StoredPalette => {
  const palette = value as Partial<StoredPalette> | null;
  return Boolean(palette?.light?.background && palette.dark?.background);
};

/** A settings file off the branch, read: this panel's own writing of it, and the write that keeps it here. */
interface ReadSettings {
  own: string;
  keep: () => void;
}

const ORDERING_PATH = "src/content/settings/ordering.json";

/** One settings seed: whether this browser holds a readable copy of it, and the way its text is read once it is fetched. */
interface SettingsFile {
  held: () => boolean;
  read: (text: string, path: string) => ReadSettings;
}

const SETTINGS_FILES = new Map<string, SettingsFile>([
  [
    "src/content/settings/site.json",
    {
      held: () => loadStoredSite() !== null,
      read: (text, path) => {
        const needs = `it needs ${SITE_KEYS.join(", ")}, each of them a text`;
        const site = readJson(path, text, needs, isSiteIdentity);
        return { own: toSiteSeedFileJson(site), keep: () => saveStoredSite(site) };
      },
    },
  ],
  [
    "src/content/settings/palette.json",
    {
      held: () => loadStoredPalette() !== null,
      read: (text, path) => {
        const palette = readJson(path, text, "it needs a light and a dark palette", isPalette);
        const keep = () => {
          saveStoredPalette(palette);
          applyPalette(palette);
        };
        return { own: toPaletteSeedFileJson(palette), keep };
      },
    },
  ],
  [
    ORDERING_PATH,
    {
      held: () => loadStoredOrdering() !== null,
      read: (text) => {
        const ordering = readOrdering(text);
        return { own: toOrderingSeedFileJson(ordering), keep: () => saveStoredOrdering(ordering) };
      },
    },
  ],
  [
    "src/content/settings/profile.md",
    {
      held: () => ContentService.holds("settings"),
      read: (text, path) => {
        const { attributes, body } = readFrontmatter(path, text);
        const profile = { id: "profile", type: "settings", ...attributes, body } as unknown as UserSettings;
        return { own: toMarkdownFile(profile), keep: () => ContentService.saveSettings(profile) };
      },
    },
  ],
]);

// The site takes a broken ordering for the defaults, so it reads as an empty choice here.
function readOrdering(text: string): OrderingConfig {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as OrderingConfig) : {};
  } catch {
    return {};
  }
}

// A settings file the branch lacks says nothing, except that a site without an ordering orders every section by default.
function readSettings(path: string, text: string | null): ReadSettings | null {
  const held = text ?? (path === ORDERING_PATH ? "{}" : null);
  return held === null ? null : SETTINGS_FILES.get(path)!.read(held, path);
}

// Every file a first sync looks at: what the branch holds, and the ordering, whose absence says something too.
const wholeOf = (remote: SyncPlan["remote"]): string[] => [...new Set([...Object.keys(remote), ORDERING_PATH])];

/** The text of each given file, or null for one the branch no longer holds.
 *  Every sync reads all it needs before it changes anything, so a read that
 *  fails leaves the record and the branch as they were. */
async function readFiles(
  cfg: RepoConfig,
  remote: SyncPlan["remote"],
  paths: string[],
  onRead?: OnRead
): Promise<Map<string, string | null>> {
  const texts = new Map<string, string | null>(paths.map((path) => [path, null]));
  const held = paths.filter((path) => remote[path]);
  for (const [index, path] of held.entries()) {
    texts.set(path, await getBlobText(cfg, remote[path]));
    onRead?.(index + 1, held.length);
  }
  return texts;
}

/** Reads files into what the record will hold, and gives back this panel's own
 *  writing of each beside the write that keeps them all. A collection is
 *  rewritten once, and whole names those whose every item is the branch's. */
function readInto(texts: Map<string, string | null>, whole: readonly PortfolioContentType[]): { own: Map<string, string>; keep: () => void } {
  const own = new Map<string, string>();
  const collections = new Map<PortfolioContentType, Map<string, AnyContentItem | null>>();
  for (const type of whole) collections.set(type, new Map());
  const settings: (() => void)[] = [];

  for (const [path, text] of texts) {
    const type = typeForPath(path);
    if (type) {
      const item = text === null ? null : parseSeedFile(type, path, text);
      if (item) own.set(path, toMarkdownFile(item));
      collections.set(type, (collections.get(type) ?? new Map<string, AnyContentItem | null>()).set(path, item));
      continue;
    }
    const file = readSettings(path, text);
    if (file) own.set(path, file.own);
    if (file) settings.push(file.keep);
  }

  const keep = () => {
    for (const [type, changes] of collections) rebuildCollection(type, changes, whole.includes(type));
    for (const store of settings) store();
  };
  return { own, keep };
}

// How this panel would write what one file of the branch says. A file nobody can read says nothing the record could
// already say, so it has no such writing and the push replaces it.
function ownWritingOf(path: string, text: string | null): string | undefined {
  try {
    return readInto(new Map([[path, text]]), []).own.get(path);
  } catch {
    return undefined;
  }
}

function rebuildCollection(type: PortfolioContentType, changes: Map<string, AnyContentItem | null>, whole: boolean): void {
  // Rebuild the collection from its current items, keyed by the seed path each
  // serializes to, and lay the fetched replacements and deletions over them.
  const dir = `${CONTENT_PREFIX}${TYPE_DIRS[type]}/`;
  const current = new Map<string, AnyContentItem>();
  for (const item of whole ? [] : ContentService.getAll(type)) {
    current.set(`${dir}${markdownFileName(item)}`, item);
  }
  for (const [path, item] of changes) {
    if (item === null) current.delete(path);
    else current.set(path, item);
  }
  ContentService.save(type, [...current.values()]);
}

/** One path a sync has settled: the branch's blob for it, and this panel's own writing, neither where the file is gone. */
interface Settled {
  sha: string | undefined;
  own: string | undefined;
}

// The base once a sync has settled some paths, beside the ones both sides already hold alike or have both let go.
// Every other path keeps the base it had, so a change this sync left alone is still seen by the next.
async function settle({ remote, local, base }: SyncPlan, settled: [string, Settled][]): Promise<SyncPlan["base"]> {
  const alike = [...pathsOf(remote, local, base)]
    .filter((path) => local[path]?.sha === remote[path])
    .map((path): [string, Settled] => [path, { sha: remote[path], own: local[path]?.content }]);
  const files = { ...base.files };
  const own = { ...base.own };
  const put = (side: Record<string, string>, path: string, sha: string | undefined) => {
    if (sha) side[path] = sha;
    else delete side[path];
  };
  for (const [path, now] of [...alike, ...settled]) {
    put(files, path, now.sha);
    put(own, path, now.own === undefined ? undefined : await gitBlobSha(now.own));
  }
  return { files, own };
}

// --- public operations ---------------------------------------------------------

/** What a completed sync actually did. */
export interface SyncResult {
  applied: number;
  pushedSha?: string;
}

/** First-connect, repository-as-source: replace the whole local record with
 *  the repo's seed files and adopt its head as the base. */
export async function adoptRemote(cfg: RepoConfig, onRead?: OnRead): Promise<SyncResult> {
  const { head, remote } = await readBranch(cfg);
  const { own, keep } = readInto(await readFiles(cfg, remote, wholeOf(remote), onRead), PORTFOLIO_CONTENT_TYPES);
  keep();
  const shas: Record<string, string> = {};
  for (const [path, text] of own) shas[path] = await gitBlobSha(text);
  saveRepoState(head, { files: remote, own: shas });
  return { applied: Object.keys(remote).length };
}

/** Fetch: take the remote side everywhere it is the settled one, plus the
 *  user's per-conflict choices. `resolutions` must cover every conflict. */
export async function fetchLatest(
  cfg: RepoConfig,
  plan: SyncPlan,
  resolutions: Record<string, Resolution>,
  onRead?: OnRead
): Promise<SyncResult> {
  const theirs = plan.conflicts.filter((c) => resolutions[c.path] === "theirs").map((c) => c.path);
  const take = [...plan.remoteChanges, ...theirs, ...filesOfLost(plan)];
  const { own, keep } = readInto(await readFiles(cfg, plan.remote, take, onRead), collectionsOfLost(plan));
  keep();

  const base = await settle(plan, take.map((path) => [path, { sha: plan.remote[path], own: own.get(path) }]));
  // The branch as it stands is now taken or answered, so all of it is agreed.
  // A file kept as mine still differs from what this side last agreed to,
  // which is how the next push knows to carry it.
  saveRepoState(plan.head, { files: plan.remote, own: base.own });
  return { applied: take.length };
}

/** Push: commit the local side everywhere it is the settled one, plus the
 *  user's per-conflict choices; conflicts resolved "theirs" and the sections
 *  lost here are applied locally instead, and what else only the branch
 *  changed is left for a fetch.
 *  Never forces: if the branch moves mid-push, GitHub rejects the ref update
 *  and the caller re-plans. */
export async function pushLocal(
  cfg: RepoConfig,
  plan: SyncPlan,
  resolutions: Record<string, Resolution>,
  message: string,
  onRead?: OnRead
): Promise<SyncResult> {
  const { changes, deletions, takeTheirs } = splitForPush(plan, resolutions);
  const { own, keep } = readInto(await readFiles(cfg, plan.remote, takeTheirs, onRead), collectionsOfLost(plan));

  let pushedSha = plan.head.commitSha;
  if (changes.length || deletions.length) {
    const result = await commitFiles(
      cfg,
      plan.head.commitSha,
      plan.head.treeSha,
      message,
      changes,
      // Deleting a path that is already gone remotely would fail the tree
      // build; only delete what the head still has.
      deletions.filter((p) => plan.remote[p])
    );
    pushedSha = result.commitSha;
  }
  keep();

  const base = await settle(plan, [
    ...changes.map(({ path, content }): [string, Settled] => [path, { sha: plan.local[path].sha, own: content }]),
    ...deletions.map((path): [string, Settled] => [path, { sha: undefined, own: undefined }]),
    ...takeTheirs.map((path): [string, Settled] => [path, { sha: plan.remote[path], own: own.get(path) }]),
  ]);
  saveRepoState({ ...plan.head, commitSha: pushedSha }, base);

  return { applied: takeTheirs.length, pushedSha };
}

/** What a push commits, and what it takes from the branch instead. */
function splitForPush(plan: SyncPlan, resolutions: Record<string, Resolution>) {
  const changes: { path: string; content: string }[] = [];
  const deletions: string[] = [];
  const takeTheirs = filesOfLost(plan);

  for (const path of plan.localChanges) changes.push({ path, content: plan.local[path].content });
  for (const path of plan.localDeletions) deletions.push(path);
  for (const c of plan.conflicts) {
    if (resolutions[c.path] === "mine") {
      if (plan.local[c.path]) changes.push({ path: c.path, content: plan.local[c.path].content });
      else deletions.push(c.path);
    } else {
      takeTheirs.push(c.path);
    }
  }

  return { changes, deletions, takeTheirs };
}
