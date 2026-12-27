import { page } from "$app/state";
import { createContext, onMount } from "svelte";
import { createI18n } from "./i18n.ts";
import { browserLocale, localizedPath, pathLocale, type Locale } from "./locale.ts";

const [getLanguage, setLanguage] = createContext<ReturnType<typeof createLanguage>>();
export { getLanguage };

function createLanguage() {
  const i18n = createI18n();
  let system = $state<Locale>("ko");
  const explicit = $derived(pathLocale(page.url.pathname));
  const locale = $derived(explicit ?? system);
  const t = $derived(i18n.getFixedT(locale));

  // Match prerendered HTML until hydration finishes. Explicit links keep their locale.
  onMount(() => {
    const detect = () => {
      system = browserLocale(navigator);
    };
    detect();
    window.addEventListener("languagechange", detect);
    return () => window.removeEventListener("languagechange", detect);
  });
  $effect(() => { document.documentElement.lang = locale; });

  return {
    get locale() { return locale; },
    get t() { return t; },
    href(path: string) { return localizedPath(path, explicit); },
  };
}

export function initializeLanguage() {
  setLanguage(createLanguage());
}
