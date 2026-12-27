import { locales, localizedPath, siteUrl } from "#lib/locale.ts";
import { navigationItems } from "#lib/navigation.ts";

export const prerender = true;

export function GET() {
  const urls = navigationItems.flatMap(({ href }) =>
    locales.map(locale => `<url><loc>${siteUrl}${localizedPath(href, locale)}</loc></url>`)
  );
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
