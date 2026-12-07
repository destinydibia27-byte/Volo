"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type MouseEvent } from "react";

/**
 * Which nav tab counts as selected. A tap moves the highlight at once, before the next page has finished
 * loading, so navigation feels instant. If the page never changes it settles back on its own.
 */
export function useNavActive() {
  const pathname = usePathname();
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => { setPending(null); }, [pathname]);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(null), 2500);
    return () => clearTimeout(t);
  }, [pending]);

  const go = useCallback((href: string, e?: MouseEvent) => {
    // Ignore "open in a new tab" style clicks, which do not change this page.
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return;
    setPending(href);
  }, []);

  return { current: pending ?? pathname, pathname, go };
}
