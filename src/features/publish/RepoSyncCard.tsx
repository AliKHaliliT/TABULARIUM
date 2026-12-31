import { useState } from "react";
import {
  CloudDownload,
  CloudUpload,
  GitBranch,
  Link2,
  Loader2,
  Unplug,
  type LucideIcon,
} from "lucide-react";
import { getBlobText, type RepoConfig } from "@/shared/api";
import {
  adoptRemote,
  clearRepoConnection,
  fetchLatest,
  loadRepoConfig,
  loadRepoState,
  planFirstPush,
  planSync,
  pushLocal,
  saveRepoConfig,
  validateVitaRepo,
  type Conflict,
  type RepoState,
  type Resolution,
  type SyncPlan,
} from "./repoSync";
import { useContent } from "@/entities/record";
import { ConfirmDialog } from "@/shared/ui";

type Task = "connect" | "fetch" | "push" | "adopt";

/** What the card says from the moment a task starts, until there is something to count or to report. */
const STARTED: Record<Task, string> = {
  connect: "Checking the repository…",
  fetch: "Looking for changes…",
  push: "Working out what changed…",
  adopt: "Reading the repository…",
};

const inputCls =
  "w-full rounded-lg border border-line bg-well px-3 py-2 text-sm text-ink outline-none focus:border-signal";

const fileLabel = (path: string) => path.replace(/^src\/content\//, "");

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const syncLabel = (state: RepoState | null) =>
  state
    ? `last sync: ${new Date(state.fetchedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
    : "no sync yet";

// What a push did, and what it took instead because this browser held no readable copy of it.
const pushed = (plan: SyncPlan, sha: string | undefined) => {
  const sent = plan.localChanges.length + plan.localDeletions.length;
  const done = sent ? `Pushed ${count(sent, "file")} (${sha?.slice(0, 7)}).` : "Nothing to push.";
  if (!plan.lost.length) return done;
  const named = plan.lost.length > 3 ? count(plan.lost.length, "section") : plan.lost.join(", ");
  return `${done} Taken from the repository, since this browser held no copy: ${named}.`;
};

const busyIcon = (busy: Task | null, kind: Task, Icon: LucideIcon) =>
  busy === kind ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />;

/**
 * The repository connection: git as the panel's backend. Fetch and push run a
 * per-file three-way merge against the connected VITA repo; files both sides
 * changed surface here as explicit conflicts resolved one by one.
 */
export const RepoSyncCard = () => {
  const { refresh } = useContent();
  // Read from the browser on every render, so a sync made here or in another tab shows as soon as it is done.
  const cfg = loadRepoConfig();
  const synced = loadRepoState();
  const [form, setForm] = useState({ owner: "", repo: "", branch: "main", token: "" });
  const [busy, setBusy] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingPlan, setPendingPlan] = useState<{ plan: SyncPlan; mode: "fetch" | "push" } | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>({});
  const [previews, setPreviews] = useState<
    Record<string, { mine: string | null; theirs: string | null } | "loading">
  >({});
  const [message, setMessage] = useState("Update content from TABULARIUM");
  const [confirmAdopt, setConfirmAdopt] = useState(false);
  const [confirmFirstPush, setConfirmFirstPush] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const onRead = (read: number, total: number) => setNotice(`Reading ${read} of ${count(total, "file")}…`);

  const run = async (kind: Task, work: () => Promise<string | null>) => {
    setBusy(kind);
    setError(null);
    setNotice(STARTED[kind]);
    try {
      setNotice(await work());
    } catch (e) {
      setNotice(null);
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const connect = () =>
    run("connect", async () => {
      const next: RepoConfig = {
        owner: form.owner.trim(),
        repo: form.repo.trim(),
        branch: form.branch.trim() || "main",
        token: form.token.trim(),
      };
      if (!next.owner || !next.repo || !next.token) {
        throw new Error("Owner, repository, and token are all required.");
      }
      await validateVitaRepo(next);
      saveRepoConfig(next);
      return "Connected. Now pick which side to start from.";
    });

  const doAdopt = () =>
    run("adopt", async () => {
      const result = await adoptRemote(cfg!, onRead);
      refresh();
      return `Fetched ${count(result.applied, "file")}; the repository is now the record.`;
    });

  const doInitialPush = () =>
    run("push", async () => {
      const plan = await planFirstPush(cfg!, onRead);
      const result = await pushLocal(cfg!, plan, {}, message, onRead);
      refresh();
      return pushed(plan, result.pushedSha);
    });

  const doFetch = () =>
    run("fetch", async () => {
      const plan = await planSync(cfg!);
      if (plan.conflicts.length) {
        setResolutions({});
        setPendingPlan({ plan, mode: "fetch" });
        return null;
      }
      const result = await fetchLatest(cfg!, plan, {}, onRead);
      refresh();
      return result.applied ? `Fetched ${count(result.applied, "changed file")}.` : "Already up to date.";
    });

  const doPush = () =>
    run("push", async () => {
      const plan = await planSync(cfg!);
      if (plan.conflicts.length) {
        setResolutions({});
        setPendingPlan({ plan, mode: "push" });
        return null;
      }
      if (!plan.localChanges.length && !plan.localDeletions.length && !plan.lost.length) {
        return "Nothing to push.";
      }
      const result = await pushLocal(cfg!, plan, {}, message, onRead);
      refresh();
      return pushed(plan, result.pushedSha);
    });

  const applyResolutions = () =>
    run(pendingPlan!.mode, async () => {
      const { plan, mode } = pendingPlan!;
      const result =
        mode === "fetch"
          ? await fetchLatest(cfg!, plan, resolutions, onRead)
          : await pushLocal(cfg!, plan, resolutions, message, onRead);
      setPendingPlan(null);
      refresh();
      return mode === "fetch"
        ? `Fetched with ${count(plan.conflicts.length, "conflict")} resolved.`
        : `Pushed with ${count(plan.conflicts.length, "conflict")} resolved (${result.pushedSha?.slice(0, 7) ?? "no commit"}).`;
    });

  const disconnect = () => {
    clearRepoConnection();
    setPendingPlan(null);
    setNotice("Disconnected. The local record stays as it is.");
  };


  const togglePreview = async (c: Conflict) => {
    if (previews[c.path]) {
      setPreviews((prev) => {
        const next = { ...prev };
        delete next[c.path];
        return next;
      });
      return;
    }
    setPreviews((prev) => ({ ...prev, [c.path]: "loading" }));
    const mine = pendingPlan?.plan.local[c.path]?.content ?? null;
    let theirs: string | null = null;
    const remoteSha = pendingPlan?.plan.remote[c.path];
    if (remoteSha) {
      try {
        theirs = await getBlobText(cfg!, remoteSha);
      } catch {
        theirs = "(could not load the branch copy)";
      }
    }
    setPreviews((prev) => ({ ...prev, [c.path]: { mine, theirs } }));
  };

  const allResolved =
    pendingPlan !== null &&
    pendingPlan.plan.conflicts.every((c) => resolutions[c.path] !== undefined);

  // Fetch and push wait for a running task and for open conflicts.
  const syncLocked = busy !== null || pendingPlan !== null;

  return (
    <div className="bg-card border border-line rounded-2xl p-6 sm:p-8 space-y-4">
      <div>
        <div className="mb-1 flex items-center gap-2">
          <GitBranch size={16} className="text-muted" />
          <h2 className="text-lg font-semibold text-ink">
            Repository connection
          </h2>
        </div>
        <p className="m-0 text-sm text-muted">
          Connect the panel to your VITA site repository and git becomes the backend.
          Fetch pulls the seed files into this record, push commits your edits back, and
          files changed on both sides come back as conflicts you resolve one by one. The
          connection needs a fine-grained personal access token with read and write on
          Contents for that one repository, and it never leaves this browser.
        </p>
      </div>

      {!cfg ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className={inputCls}
            placeholder="Owner (e.g. AliKHaliliT)"
            value={form.owner}
            onChange={(e) => setForm({ ...form, owner: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Repository (e.g. AliKHaliliT)"
            value={form.repo}
            onChange={(e) => setForm({ ...form, repo: e.target.value })}
          />
          <input
            className={inputCls}
            placeholder="Branch"
            value={form.branch}
            onChange={(e) => setForm({ ...form, branch: e.target.value })}
          />
          <input
            className={inputCls}
            type="password"
            placeholder="Fine-grained token (Contents: read/write)"
            value={form.token}
            onChange={(e) => setForm({ ...form, token: e.target.value })}
          />
          <button
            onClick={connect}
            disabled={busy !== null}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90 disabled:opacity-50 sm:col-span-2"
          >
            {busyIcon(busy, "connect", Link2)}
            Connect and validate
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            <span className="rounded border border-line-strong px-2 py-1">
              {cfg.owner}/{cfg.repo} · {cfg.branch}
            </span>
            <span>{syncLabel(synced)}</span>
          </div>

          {!synced ? (
            <div className="space-y-3 rounded-lg border border-dashed border-line-strong p-4">
              <p className="text-sm text-muted">
                First sync: pick which side is the record right now.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setConfirmAdopt(true)}
                  disabled={busy !== null}
                  className="flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {busyIcon(busy, "adopt", CloudDownload)} Use the repository (replace this record)
                </button>
                <button
                  onClick={() => setConfirmFirstPush(true)}
                  disabled={busy !== null}
                  className="flex items-center gap-1.5 rounded-lg border border-line-strong px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-signal hover:text-signal disabled:opacity-50"
                >
                  {busyIcon(busy, "push", CloudUpload)} Use this record (push it to the repository)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={doFetch}
                  disabled={syncLocked}
                  className="flex items-center gap-1.5 rounded-lg border border-line-strong px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-signal hover:text-signal disabled:opacity-50"
                >
                  {busyIcon(busy, "fetch", CloudDownload)}
                  Fetch latest
                </button>
                <button
                  onClick={doPush}
                  disabled={syncLocked}
                  className="flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {busyIcon(busy, "push", CloudUpload)}
                  Push changes
                </button>
                <input
                  className={`${inputCls} min-w-52 flex-1`}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Commit message"
                  aria-label="Commit message"
                />
              </div>
            </div>
          )}

          {pendingPlan && (
            <div className="space-y-3 rounded-lg border border-signal/60 p-4">
              <p className="text-sm font-medium text-ink">
                {count(pendingPlan.plan.conflicts.length, "file")} changed on both sides.
                Choose per file, then apply.
              </p>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {pendingPlan.plan.conflicts.map((c) => (
                  <div key={c.path} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-mono text-xs text-ink">
                      {fileLabel(c.path)}
                      {c.kind !== "edit" && (
                        <span className="ml-2 text-muted">
                          ({c.kind === "local-delete" ? "deleted here, edited there" : "edited here, deleted there"})
                        </span>
                      )}
                    </span>
                    <span className="flex gap-1">
                      <button
                        onClick={() => togglePreview(c)}
                        className="rounded border border-line-strong px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:text-signal"
                      >
                        {previews[c.path] ? "Hide" : "View"}
                      </button>
                      {(["mine", "theirs"] as const).map((r) => (
                        <button
                          key={r}
                          onClick={() => setResolutions((prev) => ({ ...prev, [c.path]: r }))}
                          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                            resolutions[c.path] === r
                              ? "bg-ink text-surface"
                              : "border border-line-strong text-muted hover:text-signal"
                          }`}
                        >
                          {r === "mine" ? "Keep mine" : "Take theirs"}
                        </button>
                      ))}
                    </span>
                    {previews[c.path] === "loading" && (
                      <p className="m-0 w-full text-xs text-muted">Loading the branch copy…</p>
                    )}
                    {previews[c.path] && previews[c.path] !== "loading" && (
                      <div className="grid w-full grid-cols-2 gap-2">
                        {(["mine", "theirs"] as const).map((side) => {
                          const body = (previews[c.path] as { mine: string | null; theirs: string | null })[side];
                          return (
                            <div key={side} className="min-w-0">
                              <p className="m-0 mb-1 text-xs font-medium text-muted">
                                {side === "mine" ? "Mine" : "Theirs"}
                              </p>
                              <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap rounded border border-line-strong bg-well p-2 text-xs text-ink">
                                {body ?? "(deleted on this side)"}
                              </pre>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={applyResolutions}
                  disabled={!allResolved || busy !== null}
                  className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  Apply resolutions
                </button>
                <button
                  onClick={() => { setPendingPlan(null); setPreviews({}); }}
                  className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium text-muted hover:text-signal"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <button
            onClick={() => setConfirmDisconnect(true)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted hover:text-signal"
          >
            <Unplug size={13} /> Disconnect (keeps the local record)
          </button>
        </>
      )}

      {error && <p className="m-0 text-sm text-danger">{error}</p>}
      {notice && <p className="m-0 text-sm text-signal">{notice}</p>}

      <ConfirmDialog
        open={confirmAdopt}
        title="Replace this record?"
        message="Everything in the panel (content, profile, site identity, palette) is replaced by the repository's seed files. Local edits that were never pushed or downloaded are gone for good."
        confirmLabel="Replace from repository"
        onConfirm={() => {
          setConfirmAdopt(false);
          void doAdopt();
        }}
        onCancel={() => setConfirmAdopt(false)}
      />
      <ConfirmDialog
        open={confirmFirstPush}
        title="Push this record?"
        message="Each section edited in this browser replaces the repository's, and an entry the repository has there and this record lacks is deleted from it. A section never edited here is taken from the repository instead."
        confirmLabel="Push to the repository"
        danger
        onConfirm={() => {
          setConfirmFirstPush(false);
          void doInitialPush();
        }}
        onCancel={() => setConfirmFirstPush(false)}
      />
      <ConfirmDialog
        open={confirmDisconnect}
        title="Disconnect the repository?"
        message="The connection and its token are removed from this browser. Your record stays exactly as it is; reconnecting later starts with a fresh first sync."
        confirmLabel="Disconnect"
        onConfirm={() => {
          setConfirmDisconnect(false);
          disconnect();
        }}
        onCancel={() => setConfirmDisconnect(false)}
      />
    </div>
  );
};
