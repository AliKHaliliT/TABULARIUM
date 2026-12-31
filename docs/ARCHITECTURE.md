# Architecture

## Tech stack

| Layer | Choice |
| ----- | ------ |
| Framework | React 19 + TypeScript |
| Build tool | Vite 7 |
| Styling | Tailwind CSS v4 (design tokens in `src/app/styles/tokens.css`) |
| Content | Markdown seed files + `front-matter` (YAML parsing) |
| Rich text | `react-quill-new` + `showdown` (Markdown to HTML) + `turndown` (HTML back) |
| Animation | Framer Motion behind `LazyMotion` (`domAnimation`, strict) |
| Testing | Vitest (`npm test`): characterization suites for the services and seeds |

## The layers and their one rule

The panel is built as one-way sliced layers. Imports point downward, never up or
sideways:

```text
app  ->  pages  ->  features  ->  entities  ->  shared
```

- **app** is the composition root: the bootstrap, the provider stack, and the chrome.
- **pages** is the one page, plus the parts only it composes (the tab strip and the
  Settings tab, which arranges three features side by side).
- **features** are the interactions with logic of their own: editing a record entry,
  editing the owner profile, appearance, site identity, and publishing.
- **entities** are the domain nouns. `record` owns the content model, both of its doors,
  and the collections every tab reads; `site` owns file-seeded identity and appearance.
- **shared** is the base: the GitHub API client, typed configuration, the small libraries,
  the UI kit, and the test helpers.

A slice is entered only through its `index.ts`, suites excepted. Same-layer slices do not
import each other, which is the reason `publish` is one feature rather than two: the repo
sync and the zip export both serialize the record through the same bundle, and splitting
them would make one feature import another. The reasoning is recorded in
[decision 0004, Build the panel as one-way sliced layers](decisions/0004-build-the-panel-as-one-way-sliced-layers.md),
and the choice to keep the record as a single entity slice in
[decision 0005, Keep the record as one entity slice](decisions/0005-keep-the-record-as-one-entity-slice.md).

## The shape of the app

One page. `src/app/App.tsx` composes the providers and the chrome around
`src/pages/admin/AdminPage.tsx`, which is the whole product: a grouped tab bar (System,
Career, Writing, Life), per-type content tables with create, edit, and delete, and the
special-cased Site, Profile, Skills, and Appearance tabs. There is no router and no server.
The chrome is the theme switch and, in a browser holding a saved copy the door refused or
found stale, a small notice at the foot of the viewport naming each copy and the way out of it.

```text
tabularium/
├── AGENTS.md                   # Agent entry point and the documentation index
├── index.html                  # The single page; mounts src/app/main.tsx
├── vite.config.ts              # Build, the @ -> src alias, and Vitest configuration
├── eslint.config.js            # Flat ESLint configuration; carries the layer and token rules
├── tsconfig.json               # Solution file referencing the app and node configs
├── tsconfig.app.json           # Compiler options for the browser bundle under src/
├── tsconfig.node.json          # Compiler options for the build tooling (vite.config.ts)
│
├── scripts/                    # Tracked repository tooling
│   ├── audit-docs.mjs          # The docs audit; the gate's Docs command
│   ├── audit-docs-selftest.mjs # Proves every rule of the audit against a planted defect
│   ├── cut-edition.mjs         # The edition tool; cuts the tree a public repository receives
│   └── save-work.mjs           # The save tool; keeps unfinished work where it outlives the machine
│
├── docs/                       # Technical documentation (indexed in AGENTS.md)
│
├── src/
│   ├── app/                    # Composition root: bootstrap, providers, chrome, tokens
│   ├── pages/                  # The one page: the tab strip and the settings surfaces
│   ├── features/               # edit-record, edit-settings, appearance, site-identity, ordering, publish
│   ├── entities/
│   │   ├── record/             # Content model, both doors, the collections
│   │   └── site/               # Identity, palette, page copy, section ordering
│   ├── shared/                 # api, config, lib, ui, testing
│   └── content/                # The demo record this panel edits
│
└── tests/                      # Vitest suites mirroring the src structure
    ├── setup.ts                # Refuses any connection that would leave the loopback
    └── src/
```

## Data flow

```text
src/content/**/*.md (demo seed)
  -> entities/record/seed.ts     import.meta.glob at build time; parses and checks frontmatter
  -> entities/record/store.ts    checks localStorage first, falls back to the parsed files
  -> entities/record/context.ts  React context; typed collections, saved-copy notes, and writers
  -> the admin tabs              consume via useContent()
```

Edits are stored in localStorage under `os_content_<type>` and `os_settings` and shadow
the seed; clearing browser storage resets everything, which is intentional. Saves record a
fingerprint of the bundled seed, so a rebuild that changes shadowed markdown is caught on the
next read, and the shell names the key to clear in a notice while the saved copy still wins.
A synced browser gets no such notice, since what it publishes is in the repository.
All writes go through `safeSetItem` (`src/shared/lib/storage.ts`), where a refused write
raises a one-time alert. A form reads what it edits through `useStoredForm` each time it is
drawn and starts over when the stored value is another one, and `src/app/OtherTabs.tsx` reads
the record again when another tab writes, so a sync or a save shows in every tab without a
reload, under
[decision 0031, Let the screen follow what the browser stores](decisions/0031-let-the-screen-follow-what-the-browser-stores.md).

## The record boundary

Content reaches the panel through two doors, and neither is trusted by construction.
`entities/record/schema.ts` holds the contract both are checked against, and a violation
becomes a `RecordContractError` naming the file or the storage key.

The two doors fail differently on purpose. Bundled markdown is committed content, so a
file whose frontmatter cannot produce a valid item is an authoring bug and the loader
throws with the path. The localStorage override is what this panel and its predecessors
wrote, so a malformed value is set aside, the committed seed is served instead, and the
shell names the copy in a notice, which keeps a stale key from breaking the editor
that has to fix it. See
[decision 0006, Guard the record with hand-written validators](decisions/0006-guard-the-record-with-hand-written-validators.md) and
[decision 0022, Name a refused or stale saved copy on the panel](decisions/0022-name-a-refused-or-stale-saved-copy-on-the-panel.md).

## What the panel exports

This app is the ecosystem's only writer; everything it produces is a file the sister repos
commit or import:

- **Content markdown** per item (Download MD in any table), destined for the VITA repo's
  `src/content/<type>/`. Each field goes out in the plainest form the site's own parser reads
  back as the same value, under
  [decision 0029, Write each field in the plainest form that reads back](decisions/0029-write-each-field-in-the-plainest-form-that-reads-back.md).
- **`site.json` and `palette.json`** from the Site and Appearance tabs, the identity and
  palette seeds the VITA build bakes into its `index.html`.
- **`portfolio.json`** from Site, Portfolio export (`src/features/publish/snapshot.ts`,
  contract in `src/features/publish/contract.ts`, format `vita-portfolio`, versioned): the
  full record snapshot the EPITOMA builder imports, doubling as a backup format.

## The shared core

`src/entities/record/model.ts`, the record's doors, its context, and the small modules
(labels, linkIcons, palette, site, text, and friends) are this repo's own copies of code
that also lives in VITA. The ecosystem shares by copying, never by importing, so a change to the content
model or the portfolio contract must be propagated to the sister repos by hand; the
characterization tests on each side pin the behavior that must stay in agreement.

## Known constraints

- The bundled seed is the fantasy demo record; the panel edits localStorage shadows of it.
  Editing a real record means seeding these folders with the real markdown or accepting
  the shadow workflow.
- Everything is client-side; there is no authentication because there is nothing remote to
  protect.
- The `settings` content type is a single object, not an array, and is handled separately
  in the service and context.

## The repository connection

Git is the panel's backend, reached straight from the browser over the GitHub REST API
with a fine-grained token (Contents read/write on the one site repo) that never leaves
localStorage. `shared/api/github.ts` is the thin API client, the one module that speaks
HTTP; `features/publish/repoSync.ts` is the engine. A connect first validates that the target actually is a VITA (it must
carry `src/content/settings/site.json` and `profile.md`) and refuses anything else.

Sync is a per-file three-way merge. The serialized local record is ours and the branch head
is theirs. The base recorded at the last fetch or push holds two shas a path, the branch's
blob and the panel's own writing of the same file, so each side is measured against its own
last copy and a file nobody edited is left as its author laid it out, under
[decision 0030, Measure each side of a sync against its own last copy](decisions/0030-measure-each-side-of-a-sync-against-its-own-last-copy.md).
Local shas are computed in the browser (git's own `blob` hash via WebCrypto), so planning
needs no downloads. Files only one side touched sync silently; files both sides touched
surface in the UI as conflicts resolved per file (keep mine or take theirs), covering the
edited-here-deleted-there cases too. Every sync reads and checks what it needs before it
changes anything, so a read that fails leaves both sides as they were. Pushes go through the Git Data API as one atomic
commit and never force. If the branch moves mid-push, GitHub rejects the ref update and
the user fetches first. Files under `src/content` that the panel does not model are
invisible to sync and can never be deleted by a push. The first connect has no base, so
the owner picks a direction explicitly, and a dialog says what it replaces: adopt the
repository (replace the local record) or push the local record, which reads the branch first
and leaves every file that already says the same.

Where the browser holds no readable copy of a section, a collection's folder or one settings
file, the panel shows the demo in its place, and the demo has no say in a sync. No push sends
it or deletes what it lacks, any sync takes the section whole from the branch, and until then
a synced panel offers no editor for it, under
[decision 0032, Give a section without a copy no say in a sync](decisions/0032-give-a-section-without-a-copy-no-say-in-a-sync.md).

## The zip bundle

For the no-repo workflow, the export card serializes the same record to seed files (every
item as markdown plus the three settings seeds, in the site repo's `src/content` layout)
and packs them with `shared/lib/zip.ts`, a dependency-free STORE-method zip writer. The manual
contract is unzip, diff, commit. The archive cannot delete files, so removals made in the
panel must be mirrored by hand, and it knows nothing about edits made in the repo since
the record was last fetched.

## Testing

Five rules hold however broad the suite is. Suites live in `tests/`, mirroring the source
tree, one suite named after the unit it covers. A collaborator is replaced only at an
architectural seam, by a hand-written fake satisfying the contract it stands in for, never by
mocking a module's internals, since a test bound to an implementation voids the
substitutability the layering exists to provide. And no coverage threshold is imposed, because
a percentage gate buys assertions that assert nothing, so breadth stays a judgment call while
placement and substitution do not. And a test is proved by the failure it catches, named
before it is written, watched failing against a mutation after, and watched failing again when
the fix it guards is reverted, because a test that has never failed has proved only that it
runs. And no request leaves the loopback, `tests/setup.ts` refusing any connection to another
host before its socket opens and a test that must reach a host naming it in the open, because
an adapter that resolves its credentials from the environment is a working adapter on a
machine that has them. The suite runs in a shuffled order under a seed the run prints, so a
test that leans on its neighbor fails on the day it is written. `vite.config.ts` gives a case a
minute, because a case ends as soon as it is done, so the long limit costs a passing suite
nothing and a short one fails a sound suite on a busy machine.

The suites here are characterization and unit tests over the content loader, the record's
door and labels, the seed files it writes, the record editor's draft, the conversions behind
the rich-text field, the publish exports, the repository sync, the identity and palette seeds,
and the text and month libraries. The reasoning behind the rules is recorded in
[decision 0010, Adopt the style's test contract](decisions/0010-adopt-the-styles-test-contract.md),
and the rules themselves are owned by the style.

The workflow runs the suite as one job a share, beside the check job, through the test runner's
own `--shard`, and its list holds one share here. A share is added while the slowest test job
still outlasts the check job and no further, since past that point it buys only its own setup.
The times come from this repository's own runs, and the record of the change states them.

## Exemplars

The map says where things live; these files say how they read. An artifact of a kind listed
here is cut from its exemplar and rewritten, never written fresh from the rule, because the
rule names what must exist and only these bytes carry the dialect.

- An entity slice with both doors: `src/entities/record/model.ts`, `seed.ts`, and `store.ts`.
- A settings feature with a browser draft and a seed download: `src/features/ordering/`.
- The network door: `src/shared/api/github.ts`.
- A publish suite: `tests/src/features/publish/snapshot.test.ts`.
- A decision record: `docs/decisions/0014-edit-the-pin-and-the-section-order.md`.
