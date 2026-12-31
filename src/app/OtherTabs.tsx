import { useEffect } from "react";
import { useContent } from "@/entities/record";
import { bootPalette } from "@/entities/site";

// A sync writes dozens of keys in one go and the browser reports each, so the
// record is read again once they have all arrived.
const SETTLED_MS = 100;

/**
 * Follows what another tab of this browser stores, so a sync or a save made
 * there shows here without a reload.
 *
 * @returns Nothing to draw.
 */
export const OtherTabs = () => {
  const { refresh } = useContent();
  useEffect(() => {
    let due: ReturnType<typeof setTimeout> | undefined;
    // The browser tells every tab but the one that wrote.
    const heard = () => {
      clearTimeout(due);
      due = setTimeout(() => {
        bootPalette();
        refresh();
      }, SETTLED_MS);
    };
    window.addEventListener("storage", heard);
    return () => {
      clearTimeout(due);
      window.removeEventListener("storage", heard);
    };
  }, [refresh]);
  return null;
};
