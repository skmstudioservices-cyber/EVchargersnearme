import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: "https://evchargersnearme.pages.dev",
  output: "static",
  publicDir: "./astro-public",
  outDir: "./dist",
  trailingSlash: "always",
  build: { format: "directory" },
  vite: {
    plugins: [tailwindcss()],
  },
});
