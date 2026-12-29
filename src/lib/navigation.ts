import { stripLocale } from "./locale.ts";

// 메뉴와 Continue 버튼, 페이지 전환에 같은 순서를 사용한다.
export const navigationItems = [
  { key: "home", label: "Home", href: "/" },
  { key: "about", label: "About", href: "/about" },
  { key: "works", label: "Works", href: "/works" },
  { key: "contact", label: "Contact", href: "/contact" },
] as const;

export type NavigationHref = (typeof navigationItems)[number]["href"];

export function navigationRoute(href: NavigationHref) {
  return `/[[lang=locale]]${href === "/" ? "" : href}` as const;
}

export function navigationIndex(path: string) {
  const pathname = stripLocale(path);
  let matchedIndex = -1;

  // 상세 페이지는 경로가 가장 길게 일치하는 메뉴에 포함한다.
  for (const [index, item] of navigationItems.entries()) {
    if (pathname === item.href) return index;
    if (!pathname.startsWith(item.href + "/")) continue;

    const matched = navigationItems[matchedIndex];
    if (!matched || item.href.length > matched.href.length) {
      matchedIndex = index;
    }
  }

  return matchedIndex;
}

export function nextNavigationItem(path: string) {
  const index = navigationIndex(path);
  if (index < 0) return;

  return navigationItems[(index + 1) % navigationItems.length];
}
