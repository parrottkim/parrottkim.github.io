import { readable } from "svelte/store";

// app.html sets data-theme before first paint and follows the OS preference.
export const theme = readable({ dark: false, background: "#f2f3f4" }, (set) => {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const update = () => {
    set({
      dark: root.dataset.theme === "dark",
      background: getComputedStyle(root).getPropertyValue("--transition-background").trim(),
    });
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
