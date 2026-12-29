import ko from "./data/ko.json" with { type: "json" };
import en from "./data/en.json" with { type: "json" };

export const messages = { ko, en };
export const locales = ["ko", "en"] as const;
export type Locale = (typeof locales)[number];
export const siteUrl = "https://parrottkim.github.io";

export function isLocale(value: string): value is Locale {
  return locales.some((locale) => locale === value);
}

export function browserLocale({
  languages,
  language,
}: Pick<Navigator, "languages" | "language">): Locale {
  for (const languageTag of languages?.length ? languages : [language]) {
    const languageCode = languageTag.split("-", 1)[0].toLowerCase();
    if (isLocale(languageCode)) return languageCode;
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
