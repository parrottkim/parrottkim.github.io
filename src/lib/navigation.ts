import { stripLocale } from "./locale.ts";

// Display order for the site menu, Continue links and page transitions.
export const navigationItems = [
  { key: "home", label: "Home", href: "/" },
  { key: "about", label: "About", href: "/about" },
  { key: "works", label: "Works", href: "/works" },
  { key: "contact", label: "Contact", href: "/contact" },
] as const;

// Detail pages inherit the most specific matching menu section.
export function navigationIndex(path: string) {
  path = stripLocale(path);
  let match = -1;
  for (const [index, { href }] of navigationItems.entries()) {
    if (path === href) return index;
    if (path.startsWith(href + "/") && (match < 0 || href.length > navigationItems[match].href.length)) {
      match = index;
    }
  }
  return match;
}

export function nextNavigationItem(path: string) {
  const index = navigationIndex(path);
  return index < 0 ? undefined : navigationItems[(index + 1) % navigationItems.length];
}
