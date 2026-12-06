import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Providers } from "./providers";
import { SiteHeader } from "./components/SiteHeader";
import { IntroSlides } from "./components/IntroSlides";
import { MobileTabBar } from "./components/MobileTabBar";
import { contractEventsUrl } from "../lib/explorer";
import Link from "next/link";

// Runs before first paint: use the saved choice, else the device setting. Keeps the page from
// flashing light when the person prefers dark.
const THEME_SCRIPT = `(function(){var t=null;try{t=localStorage.getItem("volo-theme")}catch(e){}if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)})();`;

export const metadata: Metadata = {
  title: { default: "Volo", template: "%s · Volo" },
  description: "Describe an onchain action in plain English, review the rules, and verify every transaction.",
};

// "cover" lets the page use the full phone screen so the tab bar can sit above the home bar (safe-area insets).
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const contract = process.env.NEXT_PUBLIC_PULSE_CONTRACT_ADDRESS;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen font-sans">
        <Providers>
          <SiteHeader />
          <IntroSlides />
          <MobileTabBar contractUrl={contract ? contractEventsUrl(contract) : null} />
          <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10 max-md:pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))]">{children}</div>
          <footer className="mx-auto hidden max-w-2xl space-y-1 px-4 pb-10 text-center text-xs text-slate-600 sm:px-6 md:block">
            <p>
              <Link className="font-medium text-link hover:underline" href="/welcome">How Volo works</Link>
              {contract && (
                <>
                  {" · "}
                  <a className="font-medium text-link hover:underline" href={contractEventsUrl(contract)} target="_blank" rel="noopener noreferrer">
                    View the contract on Arbiscan
                  </a>
                </>
              )}
            </p>
            <p className="text-muted">Volo is an unaudited testnet prototype on Arbitrum Sepolia. Do not use funds you cannot afford to lose.</p>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
