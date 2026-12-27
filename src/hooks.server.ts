import type { Handle } from "@sveltejs/kit/hooks";
import { pathLocale } from "#lib/locale.ts";

export const handle: Handle = ({ event, resolve }) => resolve(event, {
  transformPageChunk: ({ html }) =>
    html.replace('<html lang="ko">', `<html lang="${pathLocale(event.url.pathname) ?? "ko"}">`),
});
