"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { addressUrl, shortAddr } from "../../lib/explorer";
import { Presence } from "./Presence";

const ICON = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", className: "h-4 w-4 shrink-0", "aria-hidden": true } as const;
const ITEM =
  "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-brand-soft hover:text-brand-ink focus-visible:bg-brand-soft focus-visible:text-brand-ink focus-visible:outline-none";

/**
 * One account chip instead of a loose address, network name and Disconnect link.
 * Tapping it opens a small menu: the full account details, copy, explorer, settings and disconnect.
 */
export function AccountMenu({
  address, networkName, wrongNetwork, switching, onSwitch, onDisconnect,
}: {
  address: string;
  networkName: string;
  wrongNetwork: boolean;
  switching: boolean;
  onSwitch: () => void;
  onDisconnect: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // Close on Escape or a tap outside; arrow keys move between the menu items.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close(true); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      if (items.length === 0) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[next].focus();
    };
    const onPointer = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) close(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onPointer); };
  }, [open, close]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(address);
      ok = true;
    } catch {
      // The modern clipboard can be blocked (insecure page, older browser). The older route still works there.
      const keep = document.activeElement as HTMLElement | null;
      const ta = document.createElement("textarea");
      ta.value = address;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove();
      keep?.focus();
    }
    if (ok) { setCopied(true); return; }
    // Last resort: select the address so it can be copied by hand.
    const el = document.getElementById(`${menuId}-addr`);
    if (el) { const r = document.createRange(); r.selectNodeContents(el); const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r); }
  }

  const row = (icon: ReactNode, label: ReactNode) => (<>{icon}<span className="flex-1">{label}</span></>);

  return (
    <div ref={rootRef} className="md:relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="Account menu"
        title={address}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 whitespace-nowrap rounded-full border border-edge bg-card px-3 py-1.5 text-sm shadow-card transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric"
      >
        <span className={`h-2 w-2 rounded-full ${wrongNetwork ? "bg-amber-500" : "bg-success"}`} aria-hidden="true" />
        <span className="sr-only">{wrongNetwork ? "Wrong network" : "Connected"}:</span>
        <span className={`font-mono text-[13px] font-medium text-navy ${wrongNetwork ? "hidden sm:inline" : ""}`}>{shortAddr(address)}</span>
        {wrongNetwork && <span className="text-xs font-semibold text-amber-600">Wrong network</span>}
        <svg {...ICON} className={`h-3.5 w-3.5 text-muted transition-transform ${open ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
      </button>

      <Presence
        show={open}
        id={menuId}
        role="menu"
        aria-label="Account"
        className="absolute right-0 top-full z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-3xl border border-edge bg-card p-2 text-left shadow-card"
      >
        <div className="px-3 pb-2 pt-2">
          <p className="text-xs text-muted">Connected wallet</p>
          <p id={`${menuId}-addr`} className="mt-0.5 break-all font-mono text-[13px] font-medium text-navy">{shortAddr(address)}</p>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600">
            <span className={`h-1.5 w-1.5 rounded-full ${wrongNetwork ? "bg-amber-500" : "bg-success"}`} aria-hidden="true" />
            {wrongNetwork ? "Wrong network" : networkName}
          </p>
        </div>

        {wrongNetwork && (
          <button role="menuitem" type="button" className="btn-secondary mb-1 w-full !py-2" disabled={switching} onClick={onSwitch}>
            {switching ? "Switching…" : "Switch to Arbitrum Sepolia"}
          </button>
        )}

        <div className="my-1 border-t border-line" />
        <button role="menuitem" type="button" className={ITEM} onClick={copy}>
          {row(
            <svg {...ICON}><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" /></svg>,
            <span aria-live="polite">{copied ? "Copied" : "Copy address"}</span>,
          )}
        </button>
        <a role="menuitem" className={ITEM} href={addressUrl(address)} target="_blank" rel="noopener noreferrer" onClick={() => close()}>
          {row(<svg {...ICON}><path d="M14 4h6v6M20 4l-9 9M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" /></svg>, "View on Arbiscan")}
        </a>
        <Link role="menuitem" className={ITEM} href="/settings" onClick={() => close()}>
          {row(<svg {...ICON}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>, "Settings")}
        </Link>
        <div className="my-1 border-t border-line" />
        <button role="menuitem" type="button" className={`${ITEM} !text-red-600 hover:!bg-red-500/10`} onClick={() => { close(); onDisconnect(); }}>
          {row(<svg {...ICON}><path d="M9 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20H9M16 16l4-4-4-4M20 12H9" /></svg>, "Disconnect")}
        </button>
      </Presence>
    </div>
  );
}
