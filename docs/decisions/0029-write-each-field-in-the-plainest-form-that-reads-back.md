# 0029. Write each field in the plainest form that reads back

Status: Accepted
Date: 2026-12-31

## Context

The panel writes seed files for the single download, the zip, and the push, through one
function. It wrote a text as it stood, put one that held a colon between quotes without
escaping the quotes inside it, and gave a garden note's kind the key the record keeps it
under. The site reads those files with a YAML parser, which takes an unquoted day for a
moment in time and an unquoted year for a number, and which reads a note's kind from another
key. The first pull from a real deployment raised the question of what a push would send
back.

## Evidence

Run on 2026-12-31, each file read as the site's loader reads it, written out by the panel,
and read again. Of the 128 markdown files of a real deployment, 51 came back with a value
changed, 9 days as moments and 42 years as numbers, and one no longer parsed, since its title
held a colon and quotes. Laid over a copy of that deployment, the files passed its build,
failed seven of its tests, and opened a blank page, because the loader stops at a file it
cannot read. Of the demo record's 59 files 18 came back changed, three of them garden notes
without their kind.

With the change none comes back changed in either set, and the 128 files take 14
milliseconds to write.

## Options considered

- **Quote every text.** It is always right and it is the simplest rule. A file a person wrote
  plain would come back requoted line by line at its first edit, and whoever reads the
  difference has to find the edit in it. Refused.
- **Take the YAML library's own writer.** The panel would depend by name on a package it holds
  only through another, and that writer folds long lines and quotes by its own taste, so a
  hand-written file would change by more than the edit. Refused.
- **List the shapes a parser takes for something else.** The list belongs to the parser, and
  asking the parser costs one call. Refused.

## Decision

Each field is written the way a person would write it, a list entry by entry and a text of
several lines as a block, and is read back by the parser the loader uses. Where the value
differs, the field is written as JSON, which YAML reads as it stands. An empty text and an
empty list are not written, since the loader takes an absent field for the same thing. A
garden note's kind goes out under `type`, the key the loader reads it from.

## Consequences

No value leaves the panel in a form the site reads as another value, whatever characters it
holds, and a value nobody thought of is judged by the parser like every other. A file the
panel rewrites after an edit still loses its comments, which the record never held.
