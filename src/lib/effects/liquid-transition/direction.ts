import { navigationIndex } from "#lib/navigation.ts";
import { stripLocale } from "#lib/locale.ts";

export type TransitionDirection = { mode?: "converge"; reverse: boolean };

export function resolveTransition(
  fromPath: string,
  toPath: string,
  delta?: number,
): TransitionDirection {
  const from = stripLocale(fromPath);
  const to = stripLocale(toPath);
  if (from !== to && (from === "/" || to === "/")) {
    return { mode: "converge", reverse: to === "/" };
  }

  if (delta !== undefined) return { reverse: delta < 0 };

  const source = navigationIndex(from);
  const target = navigationIndex(to);
  if (source >= 0 && target >= 0 && source !== target) {
    return { reverse: target < source };
  }

  // 같은 메뉴 안에서는 상위 경로로 돌아갈 때만 역방향이다.
  return { reverse: from.startsWith(to + "/") };
}
