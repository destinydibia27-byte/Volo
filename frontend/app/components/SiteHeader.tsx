"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { Presence } from "./Presence";
import { ThemeToggle } from "./ThemeToggle";
import { WalletButton } from "./WalletButton";

const NAV = [
  { href: "/", label: "Automate" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/activity", label: "Activity" },
  { href: "/settings", label: "Settings" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  // Where the sliding highlight sits. It only animates after its first placement, so it never slides in from the corner.
  const [pill, setPill] = useState<{ x: number; w: number; animate: boolean } | null>(null);
  const measure = useCallback(() => {
    const el = navRef.current?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!el || el.offsetWidth === 0) { setPill(null); return; }
    setPill((prev) => ({ x: el.offsetLeft, w: el.offsetWidth, animate: prev !== null }));
  }, []);
  const isActive = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/review") : pathname.startsWith(href));

  useEffect(() => {
    measure();
    const nav = navRef.current;
    const ro = nav ? new ResizeObserver(measure) : null;
    if (nav && ro) ro.observe(nav);
    document.fonts?.ready.then(measure);
    return () => ro?.disconnect();
  }, [measure, pathname]);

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
          <button
            className="icon-btn md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M5 7h14M5 12h14M5 17h14" />}
            </svg>
          </button>
        </div>
      </div>

      <Presence show={open} enter="anim-rise" leave="leave-rise">
        <nav id="mobile-nav" aria-label="Main" className="mx-4 mb-2 rounded-3xl border border-edge bg-card px-3 py-3 shadow-card md:hidden">
          <ul className="space-y-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  onClick={() => setOpen(false)}
                  aria-current={isActive(n.href) ? "page" : undefined}
                  className={`block rounded-full px-4 py-2.5 text-sm font-semibold ${
                    isActive(n.href) ? "bg-brand-soft text-brand-ink" : "text-slate-700 hover:bg-surface"
                  }`}
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Presence>
    </header>
  );
}
