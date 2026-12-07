"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { NAV, isActivePath } from "./nav";
import { useNavActive } from "./useNavActive";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { WalletButton } from "./WalletButton";

export function SiteHeader() {
  const { current, go } = useNavActive();
  const navRef = useRef<HTMLElement>(null);
  // Where the sliding highlight sits. It only animates after its first placement, so it never slides in from the corner.
  const [pill, setPill] = useState<{ x: number; w: number; animate: boolean } | null>(null);
  const measure = useCallback(() => {
    const el = navRef.current?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!el || el.offsetWidth === 0) { setPill(null); return; }
    setPill((prev) => ({ x: el.offsetLeft, w: el.offsetWidth, animate: prev !== null }));
  }, []);
  const isActive = (href: string) => isActivePath(current, href);

  useEffect(() => {
    measure();
    const nav = navRef.current;
    const ro = nav ? new ResizeObserver(measure) : null;
    if (nav && ro) ro.observe(nav);
    document.fonts?.ready.then(measure);
    return () => ro?.disconnect();
  }, [measure, current]);

  return (
    <header className="sticky top-0 z-40 bg-surface/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-4 px-4 sm:px-6 md:grid md:grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center gap-2.5 md:justify-self-start">
          <Link href="/" aria-label="Volo home" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
            <Logo />
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-edge bg-card px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600 lg:inline-flex" title="Volo runs on the Arbitrum Sepolia test network">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            Testnet
          </span>
        </div>

        <nav ref={navRef} aria-label="Main" className="relative mx-auto hidden items-center gap-1 rounded-full border border-edge bg-card p-1 shadow-card md:flex">
          <span
            aria-hidden="true"
            className={`nav-pill pointer-events-none absolute bottom-1 left-0 top-1 rounded-full bg-brand-soft ${pill?.animate ? "is-animated" : ""}`}
            style={pill ? { width: pill.w, transform: `translateX(${pill.x}px)` } : { width: 0, opacity: 0 }}
          />
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              onClick={(e) => go(n.href, e)}
              className={`relative z-10 rounded-full px-3 py-1.5 text-sm font-semibold lg:px-4 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric ${
                isActive(n.href) ? `text-brand-ink ${pill ? "" : "bg-brand-soft"}` : "text-slate-600 hover:bg-surface hover:text-navy"
              }`}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="relative ml-auto flex items-center gap-2 md:ml-0 md:justify-self-end">
          <WalletButton />
          <ThemeToggle />
        </div>
      </div>

    </header>
  );
}
