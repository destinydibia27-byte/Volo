"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { NAV, isActivePath } from "./nav";

const SVG = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", className: "h-7 w-7", "aria-hidden": true } as const;
const ICONS: Record<string, ReactNode> = {
  Automate: (<svg {...SVG}><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" /><path d="m19 16 .7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7L19 16Z" /></svg>),
  Dashboard: (<svg {...SVG}><rect x="3" y="3" width="7.5" height="9" rx="2" /><rect x="13.5" y="3" width="7.5" height="5.5" rx="2" /><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="2" /><rect x="3" y="15.5" width="7.5" height="5.5" rx="2" /></svg>),
  Activity: (<svg {...SVG}><path d="M3 12h4l2.5-6.5 5 13L17 12h4" /></svg>),
  Settings: (<svg {...SVG}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>),
};

const NON_TEXT_INPUTS = ["checkbox", "radio", "button", "submit", "reset", "range", "file", "color", "image"];

/**
 * Phone navigation: a floating pill of icon tabs at the bottom, within thumb reach.
 * Desktop uses the pill in the header instead (this is hidden from the md breakpoint up).
 */
export function MobileTabBar({ contractUrl }: { contractUrl?: string | null }) {
  const pathname = usePathname();
  const barRef = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number; animate: boolean } | null>(null);
  const [hidden, setHidden] = useState(false);

  const measure = useCallback(() => {
    const el = barRef.current?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!el || el.offsetWidth === 0) { setPill(null); return; }
    setPill((prev) => ({ x: el.offsetLeft, w: el.offsetWidth, animate: prev !== null }));
  }, []);

  useEffect(() => {
    measure();
    const bar = barRef.current;
    const ro = bar ? new ResizeObserver(measure) : null;
    if (bar && ro) ro.observe(bar);
    return () => ro?.disconnect();
  }, [measure, pathname]);

  // Slide away while the on-screen keyboard is up (or a text field has focus), so the bar never covers what you are typing.
  useEffect(() => {
    const typing = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
      return el.tagName === "INPUT" && !NON_TEXT_INPUTS.includes((el as HTMLInputElement).type);
    };
    const update = () => {
      const vv = window.visualViewport;
      setHidden(typing() || (!!vv && vv.height < window.innerHeight * 0.75));
    };
    const afterBlur = () => setTimeout(update, 0);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", afterBlur);
    window.visualViewport?.addEventListener("resize", update);
    update();
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", afterBlur);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2 px-4 pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] pt-3 transition-[transform,opacity,visibility] duration-300 md:hidden ${
        hidden ? "invisible translate-y-6 opacity-0" : ""
      }`}
      // Clear around the bar so the page shows through it; the page colour only comes in behind the two links.
      style={{ background: "linear-gradient(to bottom, transparent 0%, transparent 38%, rgb(var(--c-surface) / 0.88) 74%, rgb(var(--c-surface)) 100%)" }}
    >
      <nav
        ref={barRef}
        aria-label="Main"
        className="pointer-events-auto relative flex w-64 max-w-full items-center rounded-full border border-edge bg-card/55 p-2.5 shadow-float backdrop-blur-xl backdrop-saturate-150"
      >
        {/* A small dot glides above the selected icon, whose lines change colour. */}
        <span
          aria-hidden="true"
          className={`nav-pill pointer-events-none absolute left-0 top-[10px] h-1.5 w-1.5 rounded-full bg-link ${pill?.animate ? "is-animated" : ""}`}
          style={pill ? { transform: `translateX(${pill.x + pill.w / 2 - 3}px)` } : { opacity: 0 }}
        />
        {NAV.map((n) => {
          const active = isActivePath(pathname, n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-label={n.label}
              title={n.label}
              aria-current={active ? "page" : undefined}
              className={`relative z-10 flex h-12 flex-1 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric motion-safe:active:scale-90 ${
                active ? "text-link" : "text-navy/60"
              }`}
            >
              {ICONS[n.label]}
            </Link>
          );
        })}
      </nav>

      {/* The two footer links sit right under the bar, on the page colour so they stay readable. */}
      <p className="pointer-events-auto text-xs">
        <Link className="font-medium text-link hover:underline" href="/welcome">How Volo works</Link>
        {contractUrl && (
          <>
            {" · "}
            <a className="font-medium text-link hover:underline" href={contractUrl} target="_blank" rel="noopener noreferrer">View the contract on Arbiscan</a>
          </>
        )}
      </p>
    </div>
  );
}
