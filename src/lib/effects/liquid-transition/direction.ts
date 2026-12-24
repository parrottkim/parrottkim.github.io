import { navigationIndex } from "../../navigation.ts";

const normalize = (path: string) => path.replace(/\/+$/, "") || "/";

export function resolveTransition(fromPath: string, toPath: string, delta?: number) {
  const from = normalize(fromPath);
  const to = normalize(toPath);
  if (from !== to && (from === "/" || to === "/")) {
    return { mode: "converge" as const, reverse: to === "/" };
  }

  if (delta !== undefined) return { reverse: delta < 0 };

  const source = navigationIndex(from);
  const target = navigationIndex(to);
  if (source >= 0 && target >= 0 && source !== target) {
    return { reverse: target < source };
  }

  // Inside a section or outside the menu, only a return to a parent goes back.
  return { reverse: from.startsWith(to + "/") };
}
