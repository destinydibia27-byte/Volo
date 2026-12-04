import { LogoLoader } from "./components/ui";

// Shown by Next.js while a page is still loading when you move between pages.
export default function Loading() {
  return <LogoLoader label="Loading" />;
}
