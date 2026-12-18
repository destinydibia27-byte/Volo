"use client";

import { useEffect, useState } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { arbitrumSepolia } from "wagmi/chains";
import { AccountMenu } from "./AccountMenu";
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

/**
 * `align` is where the pop-up menus sit under the button: "end" (right edge, for the header) or
 * "center" (for a button in the middle of a card, so menus never run off a small phone screen).
 */
export function WalletButton({ align = "end" }: { align?: "end" | "center" }) {
  // In the header the menus drop down from the right edge. In a card they open upward and centred, so they
  // neither run off a small screen nor slide under the phone tab bar.
  const pop = align === "center" ? "bottom-full left-1/2 mb-2 -translate-x-1/2" : "right-0 top-full mt-2";
  const motion = align === "center" ? { enter: "anim-fade", leave: "leave-fade" } : {};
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
    return (
      <AccountMenu
        address={address}
        networkName={chain?.name ?? "Wrong network"}
        wrongNetwork={!chain}
        switching={switching}
        onSwitch={() => switchChain({ chainId: arbitrumSepolia.id })}
        onDisconnect={() => disconnect()}
      />
    );
  }

  // Browsers announce each installed wallet by name. When any did, the generic "Injected" entry is
  // just a duplicate (and with several wallets installed it may point at the wrong one), so hide it.
  // Without an injected provider (typical on a phone browser) the generic "Injected" entry can
  // never work, so drop it and let WalletConnect / the wallet-app links take over.
  const injectedKinds = connectors.filter((c) => c.type !== "walletConnect");   // the generic one plus any wallet the browser announced
  const announced = injectedKinds.filter((c) => c.id !== "injected");
  const browserWallets = hasInjected ? (announced.length > 0 ? announced : injectedKinds) : [];
  // Inside a wallet app's own browser (a phone that already has a wallet) the direct connection is the right one,
  // so WalletConnect is only offered everywhere else: ordinary phone browsers and desktops.
  const insideWalletApp = hasInjected && isMobile;
  const wallets = insideWalletApp ? browserWallets : [...browserWallets, ...connectors.filter((c) => c.type === "walletConnect")];
  const noWalletHere = wallets.length === 0;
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

      <Presence show={picking && wallets.length > 1} {...motion} role="menu" aria-label="Choose a wallet" className={`absolute ${pop} z-30 w-56 rounded-2xl border border-edge bg-card p-1.5 shadow-card`}>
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

      <Presence show={picking && noWalletHere} {...motion} role="menu" aria-label="Open in a wallet app" className={`absolute ${pop} z-30 w-64 rounded-2xl border border-edge bg-card p-3 text-left text-xs text-slate-600 shadow-card`}>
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
        <div role="status" className={`absolute ${pop} z-30 w-64 rounded-2xl border border-line bg-card p-3 text-left text-xs text-slate-600 shadow-card`}>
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
        <p role="alert" className={`absolute ${pop} z-30 w-64 rounded-2xl border border-red-300 bg-red-50 p-3 text-left text-xs text-red-800 shadow-card`}>
          {explainConnectError(error.message, (error as { code?: number }).code)}
        </p>
      )}
    </div>
  );
}
