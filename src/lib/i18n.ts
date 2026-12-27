import { createInstance } from "i18next";
import { locales } from "./locale.ts";
import ko from "./data/ko.json" with { type: "json" };
import en from "./data/en.json" with { type: "json" };

export function createI18n() {
  const i18n = createInstance();
  void i18n.init({
    lng: "ko",
    supportedLngs: [...locales],
    fallbackLng: "en",
    load: "languageOnly",
    initAsync: false,
    resources: {
      ko: { translation: ko },
      en: { translation: en },
    },
    interpolation: { escapeValue: false },
  });
  return i18n;
}
