# 0032. Give a section without a copy no say in a sync

Status: Accepted
Date: 2026-12-31

## Context

Where this browser holds no copy of a section, or one the door refuses, the panel shows the
demo's entries in its place. The sync read the record the same way, so it took the demo for
the owner's edits and whatever the demo lacks for the owner's deletions. Add New led there
every time, because the entry it saved named no collection and the door refused the whole
section over it. The notice then told the owner to clear the copy, which led there as well.
At a first sync, the button that pushes this record stands beside the one that replaces it,
and only the second asked before it went ahead.

## Evidence

Watched on 2026-12-31 in a browser, the panel connected to a branch in memory that holds a
real deployment's 130 files.

| What was done | The push before | The push now |
| --- | --- | --- |
| A pull, one new project, and a push | Sent 5 demo projects and deleted 30 real ones | Sent the new project |
| A pull, a saved copy of the projects that the door refuses, and a push | Sent 5 demo projects and deleted 30 real ones | Sent nothing, and the 30 came back |
| Nothing edited, and a first sync that pushes this record | Sent 61 files of the demo and deleted 127 real ones | Sent nothing, and the branch's record came |

All twelve new cases of the sync's suite failed on the old engine, and eleven breaks of the
new one, each at one point, each failed a case.

## Options considered

- **Stop at the entry that named no collection.** That is the way it was met. A stricter
  check in a later version, a full storage, or a key cleared by hand ends in the same push.
  Refused.
- **Name the collection in saved copies that lack it.** An entry added after the first
  failure was saved beside the demo's entries, so a mended copy would pass the demo off as
  the owner's. Refused.
- **Refuse to sync while a section is lost.** The owner would be sent to the browser's
  storage to mend by hand what the branch still holds whole. Refused.
- **Ask before a push that deletes.** It leaves the catch to whoever reads a list of thirty
  names, and a lost profile is overwritten, which deletes nothing. Refused.

## Decision

A section is the folder of a collection or one settings file. A section this browser holds no
readable copy of takes no part in the comparison, so a push neither sends what stands in for
it nor deletes what it lacks, and any sync, in either direction, takes it whole from the
branch. A first sync therefore leaves a copy of every section here, and one missing after it
is lost.

A synced panel offers no editor for a lost section, since an entry saved over the demo would
make the demo a copy again, and says how the section comes back. The notice says the same,
and in a synced browser it no longer reports that the panel's own seed changed, which the
owner's record has nothing to do with. Pushing this record at a first sync asks first, and a
new entry names its collection.

## Consequences

The demo reaches a repository only from a section the owner edited before the first sync and
then chose to push. What was typed into a copy the door refuses is gone once a sync has
replaced the copy. A stricter check in a later version costs one fetch and no longer a
section. That the page offers no editor is held by review, since no suite here draws one.
