# Invariants

What must stay true about this panel, one row per claim, each bound to the holder that refuses a violation and graded by what its green is worth. The rulebook's section on the invariants ledger defines the columns and the five rungs; the docs audit holds that every holder is in the tree and prints every claim held by review alone on every run, and whether a claim is true stays with review.

| Claim | Held by | Rung |
| --- | --- | --- |
| Imports point downward only, from app through pages, features, and entities to shared, never back up. | `eslint.config.js` "Imports point downward only" | impossible |
| A slice is entered only through its `index.ts`. | `eslint.config.js` "Enter a slice through its index.ts" | impossible |
| Slices of one layer never import each other through the alias. | `eslint.config.js` "Slices of one layer never import each other" | impossible |
| The environment is read only through `shared/config`. | `eslint.config.js` "Read the environment through shared/config" | impossible |
| Only `shared/api` calls `fetch`, so the GitHub client is the one network door. | `eslint.config.js` "HTTP lives in its documented home" | impossible |
| Nothing in product code prints to the console. | `eslint.config.js` "no-console" | impossible |
| Colors come only from the token utilities, and no raw palette class ships. | `scripts/audit-docs.mjs` "raw palette class" | impossible |
| No test opens a connection to a host beyond this machine. | `tests/setup.ts` "refused a connection" | impossible |
| No comment in the tree defers work with a marker. | `eslint.config.js` "no-warning-comments" | impossible |
| No tracked text file carries an invisible character, a generated file apart. | `scripts/audit-docs.mjs` "checkInvisible" | impossible |
| No tracked text file holds a byte outside UTF-8, a generated file apart. | `scripts/audit-docs.mjs` "checkEncoding" | impossible |
| No two tracked names differ in capitals alone, and no two modules of a folder do once their endings are put aside, so the tree is the same on every system. | `scripts/audit-docs.mjs` "checkCapitals" | impossible |
| A word spelled in the other variety in living prose is named on every run where codespell is installed. | `scripts/audit-docs.mjs` "en-GB_to_en-US" | advised |
| No suite replaces a collaborator by patching a module's internals. | `scripts/audit-docs.mjs` "module mocking is banned" | impossible |
| An upstream entry carries no address, URL, email or absolute path, and no paragraph of one opens by saying what wrote it. | `scripts/audit-docs.mjs` "checkUpstream" | impossible |
| A record of this panel's own names the commit it is aligned to, the files its style carries verbatim stand as that alignment left them, and the alignment is within the horizon or postponed in writing by an entry that names that commit. | `scripts/audit-docs.mjs` "checkAlignment" | impossible |
| The upstream file stays in the tree while the last commit carries the style's records. | `scripts/audit-docs.mjs` "checkUpstreamKept" | impossible |
| Every install script the manifest approves belongs to a package the lock installs, at the version the lock installs. | `scripts/audit-docs.mjs` "checkApprovedScripts" | impossible |
| An edition below the snapshot holds no path the workshop withholds, and its silent version names nothing of the style. | `scripts/cut-edition.mjs` "proveSilent" | listed cases |
| A file stripped for an edition differs from its source in comments and docstrings alone. | `scripts/cut-edition.mjs` "proveStrips" | listed cases |
| A file that may be run and a symbolic link are still that in an edition committed as its cut says. | `scripts/cut-edition.mjs` "proveKinds" | listed cases |
| A save moves no branch and changes neither the index nor a file of the tree it saves. | `scripts/save-work.mjs` "proveUntouched" | listed cases |
| A save's branch that another hand has moved is never moved again by the session that made it. | `scripts/save-work.mjs` "proveOtherHands" | listed cases |
| Work brought back on another machine is the work that was saved. | `scripts/save-work.mjs` "proveBroughtBack" | listed cases |
| A committed markdown file whose frontmatter cannot make an item is refused with the file named. | `tests/src/entities/record/schema.test.ts` "names the markdown file when frontmatter cannot make an item" | listed cases |
| Every value the panel writes into a seed file reads back as the value the record held, whatever characters it holds. | `tests/src/entities/record/store.test.ts` "writes any character so that it reads back unchanged" | listed cases |
| A text keeps its ordinary spaces on its way out of the rich-text editor. | `tests/src/shared/ui/richText.test.ts` "writes the editor's spaces as spaces a line can break at" | listed cases |
| A saved copy that breaks the record's contract never reaches the editor, and its key is named. | `tests/src/entities/record/store.test.ts` "falls back to the seed and names the key refused when the override is corrupt JSON" | listed cases |
| An experience entry names only known employment kinds, one or a list of them. | `tests/src/entities/record/schema.test.ts` "rejects a kind nobody defined" | listed cases |
| A new entry leaves the collection it is added to readable, whichever collection that is. | `tests/src/features/edit-record/editDraft.test.ts` "that its collection is still read with" | listed cases |
| The editor stores no chosen kind as no field, one as a word, and several as a list. | `tests/src/features/edit-record/editDraft.test.ts` "drops the field when no kind is chosen" | listed cases |
| A saved copy that outlived a changed seed is still served, and it is named as stale. | `tests/src/entities/record/store.test.ts` "keeps serving an override that outlived a changed seed, and names it stale" | listed cases |
| The portfolio export round-trips through its file format with the contract fields intact. | `tests/src/features/publish/snapshot.test.ts` "round-trips through the file format with the contract fields intact" | listed cases |
| A file nobody edited here is never pushed, however its author laid it out. | `tests/src/features/publish/repoSync.test.ts` "leaves nothing to push while nobody has edited" | listed cases |
| A push never reverts a change the branch gained. | `tests/src/features/publish/repoSync.test.ts` "leaves a change the branch gained for the next fetch and never reverts it" | listed cases |
| A section this browser holds no readable copy of is neither sent nor deleted by a push, and any sync brings it back whole. | `tests/src/features/publish/repoSync.test.ts` "is neither sent nor deleted by a push when its copy" | listed cases |
| A pull that cannot read one of its files leaves the record as it was. | `tests/src/features/publish/repoSync.test.ts` "leaves the record as it was when one file cannot be read" | listed cases |
| A malformed saved identity or palette is refused instead of thrown. | `tests/src/entities/site/identity.test.ts` "rejects malformed payloads instead of throwing" | listed cases |
| Only a browser holding a saved copy the door refused or found stale shows the saved-copy notice. | review | review |
| What a sync brings, and what another tab saves, shows in every open form without a reload. | review | review |
| A synced panel offers no editor for a section it has lost its copy of. | review | review |
| A text nobody changed in the rich-text editor is saved as it was written. | review | review |
