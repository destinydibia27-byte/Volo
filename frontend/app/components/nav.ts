// The main navigation, shared by the desktop pill (SiteHeader) and the phone tab bar (MobileTabBar).
export const NAV = [
  { href: "/", label: "Automate" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/activity", label: "Activity" },
  { href: "/settings", label: "Settings" },
] as const;

/** Automate also covers the Review step, which is part of creating an automation. */
export const isActivePath = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" || pathname.startsWith("/review") : pathname.startsWith(href);
