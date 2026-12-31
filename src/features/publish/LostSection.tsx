/**
 * Stands where a section's editor would, while a synced browser has lost its
 * copy of that section. Only the demo could be edited there, and an entry
 * saved over the demo would go to the repository as the owner's own.
 *
 * @param props - The section, as named under `src/content`.
 *
 * @returns The card that says how the section comes back.
 */
export const LostSection = ({ section }: { section: string }) => (
  <p role="status" className="m-0 rounded-2xl border border-signal bg-card p-6 text-sm text-ink">
    This browser holds no readable copy of <code className="font-mono text-signal">{section}</code>, so there is
    nothing of yours to edit here. Fetch latest, on the Site tab, brings it back from the repository.
  </p>
);
