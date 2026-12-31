# 0030. Measure each side of a sync against its own last copy

Status: Accepted
Date: 2026-12-31

## Context

A sync is a three-way merge per file, and its base was the branch's blob at the last sync,
which both sides were measured against. A file a person laid out and the panel's own writing
of it say one thing in different bytes, so after a pull nearly every file counted as edited
here. A push also recorded the branch as it stood, with the changes it had not brought, so
the next push took the older copy here for an edit and put it back. And the panel sent an
ordering file with every push while it never read one.

## Evidence

Run on 2026-12-31 over the 130 content files of a real deployment, held on a branch in
memory. After a pull with nothing edited, a push would have sent 129 files, one of them an
ordering file nobody had made. With the change it sends none.

The new suite holds a branch of seven files laid out by hand. Seventeen of its first eighteen
cases failed on the old engine. Put back into the new one by itself, the old way of recording
a push fails the case where the branch gains a change between two pushes.

## Options considered

- **Compare what two files say instead of their bytes.** A listing of the branch gives hashes
  alone, so every plan would have to read every file, and 130 of them take half a minute.
  Refused.
- **Write each file back exactly as its author laid it out.** Keeping comments, quotes, and
  order takes a document model of YAML the panel does not carry, and it would have to be right
  for every layout, where two hashes are right for any. Refused.
- **Rewrite the branch into the panel's layout once.** It is one commit of 129 files, and the
  next file a person writes by hand brings the noise back. Refused.
- **Carry a state saved before this change over by a guess.** It cannot tell an edit from a
  layout, and a wrong guess sends 129 files or loses an edit. Refused.

## Decision

The saved state holds two hashes for each path, the branch's blob and this panel's own writing
of the same file. This side has moved where its file differs from the second, the branch where
its blob differs from the first, and a path where neither moved is left alone whatever its
bytes. A sync moves the two only for the paths it settled, so a change it left alone is still
there for the next. A state without the second hash reads as none, and the owner picks a side
once more.

Every sync reads what it needs, and checks it, before it changes anything. The first push
reads the whole branch, so a file that already says what the record says stays as it is. The
ordering file takes part like the other settings, and a branch without one stands for the
default order.

## Consequences

An untouched file stays as its author wrote it, and a push shows the edit and nothing else.
One kind of file is an exception, one whose slug names another file than its own, since the
panel names a file by its slug, and the first push renames it as it did before. A first sync
reads every file in either direction. A branch whose identity, palette, or frontmatter cannot
be read is refused by the file's name and with the reason, where a broken identity used to be
passed over in silence.
