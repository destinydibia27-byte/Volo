"use client";

import Link from "next/link";
import { LogoMark } from "./Logo";
import { EmptyState, LogoLoader } from "./ui";
import { WalletButton } from "./WalletButton";
import { useActiveAccount } from "./useActiveAccount";

/**
 * What to show when there is no usable account yet. Three different situations, three different
 * messages, so nobody is told to "connect" a wallet that is already connected:
 *   - no wallet connected
 *   - the smart account is still being prepared
 *   - the smart account cannot be prepared (with a way out: switch to the wallet in Settings)
 */
export function AccountGate({ what }: { what: string }) {
  const a = useActiveAccount();
  if (!a.connected) {
    return (
      <section aria-labelledby="login-title" className="card anim-rise mx-auto flex max-w-md flex-col items-center px-6 py-10 text-center sm:py-12">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-edge bg-card shadow-card">
          <LogoMark className="h-8 w-auto text-brand" />
        </span>
        <h2 id="login-title" className="mt-6 text-2xl font-bold tracking-tight text-navy">Welcome to Volo</h2>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-600">
          Connect your wallet to see {what}. Your wallet is your account, so there is no password or email.
        </p>
        <div className="mt-6">
          <WalletButton align="center" />
        </div>
        <p className="mt-6 text-xs text-muted">Nothing runs until you approve it in your wallet.</p>
      </section>
    );
  }
  if (a.preparing || a.walletPending) {
    return <LogoLoader label="Preparing your account" />;
  }
  return (
    <EmptyState
      title="Your smart account isn't available right now"
      action={<Link href="/settings" className="btn-primary">Open Settings</Link>}
    >
      {a.smart.error ? `${a.smart.error} ` : ""}You can switch to your own wallet in Settings and come back.
    </EmptyState>
  );
}
