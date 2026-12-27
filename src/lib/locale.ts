export const locales = ["ko", "en"] as const;
export type Locale = (typeof locales)[number];
export const siteUrl = "https://parrottkim.github.io";

export function isLocale(value: string): value is Locale {
  return locales.some(locale => locale === value);
}

export function browserLocale({ languages, language }: Pick<Navigator, "languages" | "language">): Locale {
  for (const tag of languages?.length ? languages : [language]) {
    const primary = tag.split("-", 1)[0].toLowerCase();
    if (isLocale(primary)) return primary;
  }
  return "en";
}

export function pathLocale(path: string) {
  const first = path.split("/")[1];
  return isLocale(first) ? first : undefined;
}

export function stripLocale(path: string) {
  const locale = pathLocale(path);
  return (locale ? path.slice(locale.length + 1) : path).replace(/\/+$/, "") || "/";
}

export function localizedPath(path: string, locale?: Locale): `/${string}` {
  const base = stripLocale(path);
  return (locale ? `/${locale}${base}` : base) as `/${string}`;
}
