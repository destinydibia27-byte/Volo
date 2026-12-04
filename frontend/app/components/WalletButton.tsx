"use client";

import { useEffect, useState } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { arbitrumSepolia } from "wagmi/chains";
import { shortAddr } from "../../lib/explorer";
import { Presence } from "./Presence";
import { Spinner } from "./ui";

/** How long to wait for a wallet to answer before telling the person what to check. */
const SLOW_MS = 10_000;

/** Turns a wallet's error into one sentence a person can act on. */
function explainConnectError(message: string, code?: number): string {
  const m = message.toLowerCase();
  if (code === 4001 || m.includes("user rejected") || m.includes("user denied")) return "The request was declined in your wallet. Try again when you're ready.";
  if (code === -32002 || m.includes("already pending") || m.includes("already processing")) {
    return "Your wallet already has a request waiting. Open it and approve or reject it, then try again.";
  }
  if (/no provider|not found|undefined/i.test(message)) return "No wallet found in this browser. On a phone, open Volo inside your wallet app's browser, or use WalletConnect.";
  return message.split("\n")[0];
}

export function WalletButton() {
  const { address, isConnected, chain } = useAccount();
  const { connect, connectors, isPending, error, reset, variables } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const [picking, setPicking] = useState(false);
  const [slow, setSlow] = useState(false);
  // Checked after mount so server and first client render match (no hydration mismatch).
  const [hasInjected, setHasInjected] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    setHasInjected(typeof (window as { ethereum?: unknown }).ethereum !== "undefined");
    setIsMobile(/android|iphone|ipad|ipod/i.test(navigator.userAgent));
  }, []);

  // A wallet that never answers must not leave the button spinning forever.
  useEffect(() => {
    if (!isPending) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [isPending]);

  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPicking(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking]);

  if (isConnected && address) {
    const wrongNetwork = !chain;
    return (
      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-2 rounded-full border border-edge bg-card px-3 py-1.5 text-sm shadow-card" title={address}>
          <span
            className={`h-2 w-2 rounded-full ${wrongNetwork ? "bg-amber-500" : "bg-success"}`}
            aria-hidden="true"
          />
          <span className="sr-only">{wrongNetwork ? "Wrong network" : "Connected"}:</span>
          <span className="font-mono text-[13px] font-medium text-navy">{shortAddr(address)}</span>
          <span className="hidden text-xs text-muted lg:inline">{wrongNetwork ? "Wrong network" : chain.name}</span>
        </div>
        {wrongNetwork && (
          <button
            className="btn-secondary !px-3 !py-1.5"
            disabled={switching}
            onClick={() => switchChain({ chainId: arbitrumSepolia.id })}
          >
            {switching ? "Switching…" : "Switch to Arbitrum Sepolia"}
          </button>
        )}
        <button className="btn-ghost !px-2 !py-1.5" onClick={() => disconnect()} aria-label="Disconnect wallet">
          <span className="hidden sm:inline">Disconnect</span>
          <span className="sm:hidden" aria-hidden="true">✕</span>
        </button>
      </div>
    );
  }

  // Browsers announce each installed wallet by name. When any did, the generic "Injected" entry is
  // just a duplicate (and with several wallets installed it may point at the wrong one), so hide it.
  // Without an injected provider (typical on a phone browser) the generic "Injected" entry can
  // never work, so drop it and let WalletConnect / the wallet-app links take over.
  const usable = hasInjected ? connectors : connectors.filter((c) => c.id !== "injected");
  const named = usable.filter((c) => c.id !== "injected");
  const wallets = named.length > 0 ? named : usable;
  const noWalletHere = !hasInjected && wallets.length === 0;
  // Opens this exact page inside the wallet app's own browser, where the wallet IS injected.
  const here = typeof window !== "undefined" ? window.location.host + window.location.pathname + window.location.search : "";
  const inAppLinks = [
    { name: "MetaMask", href: `https://metamask.app.link/dapp/${here}` },
    { name: "Coinbase Wallet", href: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent("https://" + here)}` },
    { name: "Trust Wallet", href: `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent("https://" + here)}` },
  ];
  const connecting = variables?.connector && "name" in variables.connector ? variables.connector.name : "your wallet";

  function start(connector: (typeof connectors)[number]) {
    setPicking(false);
    connect({ connector });
  }

  return (
    <div className="relative">
      <button
        className="btn-primary !rounded-full !px-4 !py-2"
        disabled={isPending}
        aria-haspopup={wallets.length > 1 || noWalletHere ? "menu" : undefined}
        aria-expanded={wallets.length > 1 || noWalletHere ? picking : undefined}
        onClick={() => {
          reset();
          if (noWalletHere || wallets.length > 1) setPicking((p) => !p);
          else if (wallets.length === 1) start(wallets[0]);
        }}
      >
        {isPending && <Spinner />}
        {isPending ? "Connecting…" : "Connect wallet"}
      </button>

      <Presence show={picking && wallets.length > 1} role="menu" aria-label="Choose a wallet" className="absolute right-0 top-full z-30 mt-2 w-56 rounded-2xl border border-edge bg-card p-1.5 shadow-card">
          {wallets.map((w) => (
            <button
              key={w.uid}
              role="menuitem"
              onClick={() => start(w)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-navy hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric"
            >
              {w.icon ? <img src={w.icon} alt="" className="h-6 w-6 rounded" /> : <span className="h-6 w-6 rounded bg-surface" aria-hidden="true" />}
              {w.name}
            </button>
          ))}
      </Presence>

      <Presence show={picking && noWalletHere} role="menu" aria-label="Open in a wallet app" className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-edge bg-card p-3 text-left text-xs text-slate-600 shadow-card">
          <p className="mb-2">
            {isMobile
              ? "Phone browsers can't use wallet extensions. Open Volo inside your wallet app:"
              : "No wallet detected in this browser. Install MetaMask, or open Volo in a wallet app:"}
          </p>
          <div className="flex flex-col gap-1">
            {inAppLinks.map((l) => (
              <a key={l.name} role="menuitem" href={l.href} className="rounded-xl px-3 py-2 text-sm font-medium text-navy hover:bg-brand-soft">
                Open in {l.name}
              </a>
            ))}
            {!isMobile && (
              <a role="menuitem" href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="rounded-xl px-3 py-2 text-sm font-medium text-link underline">
                Get a wallet
              </a>
            )}
          </div>
      </Presence>

      {isPending && slow && (
        <div role="status" className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-line bg-card p-3 text-left text-xs text-slate-600 shadow-card">
          Waiting for {connecting}.{" "}
          {isMobile
            ? "Check your wallet app for a request, unlock it and approve."
            : "Open the wallet extension, unlock it and approve the request."}{" "}
          <button className="font-semibold text-link underline" onClick={() => { reset(); setPicking(false); }}>
            Cancel
          </button>
        </div>
      )}

      {error && !isPending && (
        <p role="alert" className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-red-300 bg-red-50 p-3 text-left text-xs text-red-800 shadow-card">
          {explainConnectError(error.message, (error as { code?: number }).code)}
        </p>
      )}
    </div>
  );
}
