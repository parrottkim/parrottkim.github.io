import { readable } from "svelte/store";

// app.html sets the DOM theme before paint and follows OS changes.
export const theme = readable({ dark: false }, (set) => {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  let dark: boolean | undefined;
  const update = () => {
    const next = root.dataset.theme === "dark";
    if (next === dark) return;
    dark = next;
    set({ dark });
  };
  update();
  const observer = new MutationObserver(update);
  observer.observe(root, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
});

export function toggleTheme() {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
}
