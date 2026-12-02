import { http, createConfig } from "wagmi";
import { arbitrumSepolia } from "wagmi/chains";
import { injected, walletConnect } from "wagmi/connectors";
import { resolveUsdcAddress } from "./constants";

/**
 * Desktop: browser-extension wallets (MetaMask etc) via the injected connector.
 * Mobile: regular mobile browsers can't run extensions, so we add WalletConnect, which hands off
 * to the wallet app installed on the phone. It needs a free WalletConnect Cloud project id
 * (https://cloud.reown.com): set NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID. Without it the app still
 * works, and mobile users get "open in wallet app" links instead (see WalletButton).
 */
export const WALLETCONNECT_PROJECT_ID = (process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "").trim();
export const wagmiConfig = createConfig({
  // Next.js renders on the server first. Without this, a wallet connection restored from the
  // browser's storage changes the first client render ("Connect wallet" becomes the address chip)
  // and React reports a hydration mismatch (errors #418 / #423).
  ssr: true,
  chains: [arbitrumSepolia],
  connectors: [
    injected(),
    ...(WALLETCONNECT_PROJECT_ID
      ? [
          walletConnect({
            projectId: WALLETCONNECT_PROJECT_ID,
            showQrModal: true,
            metadata: {
              name: "Volo",
              description: "Volo",
              url: typeof window !== "undefined" ? window.location.origin : "https://volo.app",
              icons: [],
            },
          }),
        ]
      : []),
  ],
  transports: {
    [arbitrumSepolia.id]: http(
      process.env.NEXT_PUBLIC_ARBITRUM_SEPOLIA_RPC_URL || undefined
    ),
  },
});

export const PULSE_CONTRACT_ADDRESS = (process.env.NEXT_PUBLIC_PULSE_CONTRACT_ADDRESS ??
  "") as `0x${string}`;
export const USDC_ADDRESS = resolveUsdcAddress();
