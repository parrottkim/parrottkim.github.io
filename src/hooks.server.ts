import type { Handle } from "@sveltejs/kit/hooks";
import { isLocale } from "#lib/locale.ts";

export const handle: Handle = ({ event, resolve }) =>
  resolve(event, {
    transformPageChunk: ({ html }) =>
      html.replace(
        '<html lang="ko">',
        `<html lang="${event.params.lang && isLocale(event.params.lang) ? event.params.lang : "ko"}">`,
      ),
  });
