import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import adapter from "@sveltejs/adapter-static";

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      prerender: { entries: ["*", "/", "/ko/", "/en/"] },
      adapter: adapter({
        fallback: "404.html",
      }),
    }),
  ],
});
