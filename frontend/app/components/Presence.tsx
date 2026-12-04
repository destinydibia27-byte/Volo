"use client";

import { useEffect, useState, type HTMLAttributes, type ReactNode } from "react";

/**
 * Keeps something on screen just long enough to play its exit animation, so menus, dialogs and
 * popups fade away instead of vanishing. People who asked for reduced motion get an instant exit.
 * `ms` should match the length of the matching .leave-* animation in globals.css.
 */
export function usePresence(show: boolean, ms = 160) {
  const [mounted, setMounted] = useState(show);
  useEffect(() => {
    if (show) { setMounted(true); return; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setMounted(false); return; }
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [show, ms]);
  return { mounted: show || mounted, leaving: !show && mounted };
}

/** A wrapper that animates its content in when `show` becomes true and out when it becomes false. */
export function Presence({
  show, enter = "anim-pop", leave = "leave-pop", ms = 160, className = "", children, ...rest
}: { show: boolean; enter?: string; leave?: string; ms?: number; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  const { mounted, leaving } = usePresence(show, ms);
  if (!mounted) return null;
  return (
    <div {...rest} className={`${className} ${leaving ? leave : enter}`} aria-hidden={leaving || undefined}>
      {children}
    </div>
  );
}
