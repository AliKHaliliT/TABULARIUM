import { useState, type Dispatch, type SetStateAction } from "react";

/**
 * Form state seeded from what this browser stores, which starts over when the
 * stored value is replaced under it, by a sync here or by another tab.
 *
 * A draft nobody saved outlives every render that finds the stored value as it
 * was, so only a value that really changed takes the form's place.
 *
 * @param read - Reads the stored value, on every render.
 *
 * @returns The form's value and its setter, as `useState` gives them.
 *
 * @example
 * ```ts
 * const [form, setForm] = useStoredForm(currentSite)
 * ```
 */
export function useStoredForm<T>(read: () => T): [T, Dispatch<SetStateAction<T>>] {
  const stored = read();
  const text = JSON.stringify(stored);
  const [form, setForm] = useState(stored);
  const [seededFrom, setSeededFrom] = useState(text);
  // A render-time adjustment, https://react.dev/learn/you-might-not-need-an-effect.
  if (text !== seededFrom) {
    setSeededFrom(text);
    setForm(stored);
  }
  return [form, setForm];
}
