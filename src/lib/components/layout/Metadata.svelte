<script lang="ts">
  import { page } from "$app/state";
  import { getLanguage } from "#lib/i18n.svelte.ts";
  import { localizedPath, siteUrl, stripLocale } from "#lib/locale.ts";
  import { navigationIndex, navigationItems } from "#lib/navigation.ts";

  const language = getLanguage();
  const path = $derived(stripLocale(page.url.pathname));
  const section = $derived(navigationItems[navigationIndex(path)]);
  const key = $derived(`pages.${section?.key ?? "home"}`);
  const title = $derived(language.t(`${key}.title`));
  const description = $derived(language.t(`${key}.description`));
  const canonical = $derived(siteUrl + localizedPath(path, language.locale));
  const image = siteUrl + "/images/image.png";
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <meta name="author" content={language.t("name")} />
  <link rel="canonical" href={canonical} />
  <link rel="alternate" hreflang="ko" href={siteUrl + localizedPath(path, "ko")} />
  <link rel="alternate" hreflang="en" href={siteUrl + localizedPath(path, "en")} />
  <link rel="alternate" hreflang="x-default" href={siteUrl + path} />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content={language.t("pages.home.title")} />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={canonical} />
  <meta property="og:locale" content={language.locale === "ko" ? "ko_KR" : "en_US"} />
  <meta property="og:locale:alternate" content={language.locale === "ko" ? "en_US" : "ko_KR"} />
  <meta property="og:image" content={image} />
  <meta property="og:image:alt" content={language.t("imageAlt")} />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={description} />
  <meta name="twitter:image" content={image} />
</svelte:head>
