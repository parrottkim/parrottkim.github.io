import { resolve } from "$app/paths";
import { page } from "$app/state";
import { createContext, onMount } from "svelte";
import { navigationRoute, type NavigationHref } from "./navigation.ts";
import { messages, browserLocale, pathLocale, type Locale } from "./locale.ts";

const [getLanguage, setLanguage] = createContext<ReturnType<typeof createLanguage>>();
export { getLanguage };

function createLanguage() {
  let system = $state<Locale>("ko");
  const root = $derived(
    new URL(resolve(navigationRoute("/"), {}), page.url.href).pathname.replace(/\/$/, ""),
  );
  const pathname = (url: Pick<URL, "pathname"> = page.url) =>
    url.pathname.slice(root.length) || "/";
  const explicit = $derived(pathLocale(pathname()));
  const locale = $derived(explicit ?? system);

  // 명시된 언어가 없으면 하이드레이션 후에 브라우저 설정을 적용한다.
  onMount(() => {
    const detect = () => {
      system = browserLocale(navigator);
    };
    detect();
    window.addEventListener("languagechange", detect);
    return () => window.removeEventListener("languagechange", detect);
  });
  $effect(() => {
    document.documentElement.lang = locale;
  });

  return {
    get locale() {
      return locale;
    },
    get text() {
      return messages[locale];
    },
    pathname,
    href(path: NavigationHref) {
      return resolve(navigationRoute(path), { lang: explicit });
    },
  };
}

export function initializeLanguage() {
  const language = createLanguage();
  setLanguage(language);
  return language;
}
