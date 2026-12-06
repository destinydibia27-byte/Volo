"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { WalletButton } from "./WalletButton";
import { usePresence } from "./Presence";

/** Set once the person has finished or skipped the intro, so it only greets new users. */
const SEEN_KEY = "volo-intro-seen";
/** Anything can dispatch this event (for example the "Watch the intro" button) to replay it. */
export const SHOW_INTRO_EVENT = "volo:show-intro";

const icon = "h-10 w-10 text-brand-ink";
const svgProps = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

type Slide = { title: string; body: ReactNode; art: ReactNode };

const SLIDES: Slide[] = [
  {
    title: "Say it in a sentence",
    body: (
      <>
        Describe what you want in plain English and Volo turns it into a rule.
        <span className="mt-4 block rounded-2xl border border-line bg-surface px-4 py-3 text-left text-sm font-medium text-navy">
          “Send 20 USDC to savings every Friday”
        </span>
      </>
    ),
    art: (
      <svg {...svgProps} className={icon}>
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
        <path d="M8.5 11.5h7M8.5 14.5h4" />
      </svg>
    ),
  },
  {
    title: "You review every rule",
    body: "Before anything happens, you see the exact amount, recipient, schedule and limits. Nothing starts until you approve it in your wallet.",
    art: (
      <svg {...svgProps} className={icon}>
        <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
        <path d="M8 9h8M8 13h5" />
        <path d="m9 17.2 1.9 1.9 3.6-3.8" />
      </svg>
    ),
  },
  {
    title: "The contract keeps it safe",
    body: "The AI only reads your text and can never move money. A smart contract on Arbitrum enforces your limits, only addresses you saved can receive funds, and every run is a transaction you can open on Arbiscan.",
    art: (
      <svg {...svgProps} className={icon}>
        <path d="M12 3 4.5 6v5.5c0 4.5 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5 7.5-9.5V6L12 3Z" />
        <path d="m9 12 2.2 2.2L15.5 10" />
      </svg>
    ),
  },
  {
    title: "Connect your wallet to begin",
    body: "Your wallet is your account, so there is no password or email. Volo runs on the Arbitrum Sepolia test network, so everything uses free test tokens.",
    art: (
      <svg {...svgProps} className={icon}>
        <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v1" />
        <path d="M4 7.5V17a2 2 0 0 0 2 2h12.5a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 8H6.5A2.5 2.5 0 0 1 4 5.5" />
        <circle cx="16.5" cy="13.5" r="1" fill="currentColor" />
      </svg>
    ),
  },
];

export function IntroSlides() {
  const { isConnected } = useAccount();
  const [open, setOpen] = useState(false);
  const { mounted, leaving } = usePresence(open, 200);
  const [i, setI] = useState(0);
  const touchX = useRef<number | null>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const last = i === SLIDES.length - 1;

  const close = useCallback(() => {
    try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode: it just shows again next visit */ }
    setOpen(false);
  }, []);

  // First visit: open. Decided after mount so the server and first client render match.
  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(SEEN_KEY) === "1"; } catch { /* treat as not seen */ }
    if (!seen) setOpen(true);
    const replay = () => { setI(0); setOpen(true); };
    window.addEventListener(SHOW_INTRO_EVENT, replay);
    return () => window.removeEventListener(SHOW_INTRO_EVENT, replay);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, SLIDES.length - 1));
      else if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, close]);

  useEffect(() => { if (open) primaryRef.current?.focus(); }, [open, i]);

  if (!mounted) return null;
  const s = SLIDES[i];

  return (
    <div
      className={`${leaving ? "leave-fade" : "anim-fade"} fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/50 p-4 sm:items-center`}
      onClick={(e) => { if (e.target === e.currentTarget && !leaving) close(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="intro-title"
        className={`card ${leaving ? "leave-pop" : "anim-pop"} w-full max-w-md origin-center text-center`}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (dx < -50) setI((n) => Math.min(n + 1, SLIDES.length - 1));
          if (dx > 50) setI((n) => Math.max(n - 1, 0));
        }}
      >
        <div className="flex items-center justify-between">
          <p className="eyebrow">{i + 1} of {SLIDES.length}</p>
          {!last && (
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={close}>
              Skip
            </button>
          )}
        </div>

        <div aria-live="polite">
          {/* Re-created for each slide, so the new slide fades in. */}
          <div key={i} className="anim-fade">
            <div className="mx-auto mt-4 flex h-20 w-20 items-center justify-center rounded-full bg-brand-soft">{s.art}</div>
            <h2 id="intro-title" className="mt-5 text-2xl font-bold tracking-tight text-navy">{s.title}</h2>
            <div className="mt-2 text-sm leading-relaxed text-slate-600">{s.body}</div>
          </div>
        </div>

        <div className="mt-6 flex justify-center gap-2" aria-hidden="true">
          {SLIDES.map((_, n) => (
            <span key={n} className={`h-2 rounded-full transition-all ${n === i ? "w-6 bg-brand" : "w-2 bg-line"}`} />
          ))}
        </div>

        <div className="mt-6 flex flex-col items-center gap-3">
          {!last ? (
            <div className="flex w-full gap-2">
              {i > 0 && (
                <button className="btn-secondary flex-1" onClick={() => setI(i - 1)}>
                  Back
                </button>
              )}
              <button ref={primaryRef} className="btn-primary flex-1" onClick={() => setI(i + 1)}>
                Next
              </button>
            </div>
          ) : isConnected ? (
            <>
              <p className="text-sm font-semibold text-green-700" role="status">Wallet connected</p>
              <button ref={primaryRef} className="btn-primary w-full" onClick={close}>
                Start automating
              </button>
            </>
          ) : (
            <>
              <WalletButton align="center" />
              <button className="btn-ghost text-sm" onClick={close}>
                Look around first
              </button>
            </>
          )}
          {last && !isConnected && i > 0 && (
            <button className="text-xs font-semibold text-link underline" onClick={() => setI(i - 1)}>
              Back
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
