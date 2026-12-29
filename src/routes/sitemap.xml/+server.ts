import { resolve } from "$app/paths";
import { locales, siteUrl } from "#lib/locale.ts";
import { navigationItems, navigationRoute } from "#lib/navigation.ts";

export const prerender = true;

export function GET({ url }: { url: URL }) {
  const urls = navigationItems.flatMap(({ href }) =>
    locales.map(
      (locale) =>
        `<url><loc>${siteUrl}${new URL(resolve(navigationRoute(href), { lang: locale }), url).pathname}</loc></url>`,
    ),
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
}
