<script lang="ts">
  import { assets } from "#lib/bootstrap/assets.ts";
  import { asset, resolve } from "$app/paths";
  import { page } from "$app/state";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { pathLocale, siteUrl, type Locale } from "#lib/locale.ts";
  import { navigationIndex, navigationItems, navigationRoute } from "#lib/navigation.ts";

  const language = getLanguage();
  const pathname = $derived(language.pathname());
  const section = $derived(navigationItems[navigationIndex(pathname)]);
  const metadata = $derived(language.text.pages[section?.key ?? "home"]);
  const title = $derived(metadata.title);
  const description = $derived(metadata.description);
  const absolute = (url: string) => new URL(new URL(url, page.url.href).pathname, siteUrl).href;
  const route = $derived(navigationRoute(section?.href ?? "/"));
  const href = (lang?: Locale) => absolute(resolve(route, { lang }));
  const canonical = $derived(href(pathLocale(pathname) ?? "ko"));
  const image = $derived(absolute(asset(assets.ring)));
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <meta name="author" content={language.text.name} />
  <link rel="canonical" href={canonical} />
  <link rel="alternate" hreflang="ko" href={href("ko")} />
  <link rel="alternate" hreflang="en" href={href("en")} />
  <link rel="alternate" hreflang="x-default" href={href()} />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content={language.text.pages.home.title} />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={canonical} />
  <meta property="og:locale" content={language.locale === "ko" ? "ko_KR" : "en_US"} />
  <meta property="og:locale:alternate" content={language.locale === "ko" ? "en_US" : "ko_KR"} />
  <meta property="og:image" content={image} />
  <meta property="og:image:alt" content={language.text.imageAlt} />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={description} />
  <meta name="twitter:image" content={image} />
</svelte:head>
