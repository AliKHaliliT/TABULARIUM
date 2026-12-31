# 0031. Let the screen follow what the browser stores

Status: Accepted
Date: 2026-12-31

## Context

What the panel edits lives in the browser's storage, and the screen holds copies of it. After
a sync the collections were read again, while the cards for the identity and the ordering
kept the copy they had made when they opened. After a first pull the identity card went on
showing the demo's owner, and saving it then would have written the demo over what had just
come. A second tab learned nothing at all, and an edit saved there would have put its old list
over the new one. And while a first pull ran, the repository card showed two gray buttons and
not a word, so the owner took it for one that had done nothing.

## Evidence

Watched on 2026-12-31 in a browser, the panel connected to a branch in memory that holds a
real deployment's 130 files and answers each request after 230 milliseconds, the time GitHub
took that day. The pull took 31 seconds. Then the identity card still named the demo's owner,
and a second tab, opened after connecting, still said that nothing had been synced, each until
it was reloaded.

With the change the card counts the files from the first one on. When the pull is done, the
cards and the second tab show the pulled record by themselves. A half-typed text in the second
tab outlives a save elsewhere that does not concern it, and gives way to one that does.

## Options considered

- **Ask the owner of a second tab to reload it.** One notice would do, and it would leave to a
  person what the panel can do itself. Refused.
- **Give each store an event and each card a subscription.** The identity had both, and the
  card that needed them did not subscribe. A form that reads its store whenever it is drawn
  has nothing to remember. Refused.
- **Read many files at once to shorten the wait.** GitHub's best practices for its REST API
  ask callers to avoid concurrent requests, and the wait comes once a connection. Refused.

## Decision

A form that edits something stored is seeded through `useStoredForm`, which reads the stored
value every time the form is drawn and starts the form over when that value is another one.
The repository card reads its connection and its last sync the same way. The app layer hears
what other tabs store and reads the record again, which draws every form in the tab anew. A
sync says what it is doing from the moment it starts and counts the files it reads.

## Consequences

A new form has one way to follow its store, and needs no word from whoever writes to it. An
unsaved text is lost only where the stored value under it changes. That the screen follows is
held by review, since no suite here draws one.
