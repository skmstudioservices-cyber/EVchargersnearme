import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://evchargersnearme.pages.dev",
  output: "static",
  publicDir: "./astro-public",
  outDir: "./dist",
  trailingSlash: "always",
  build: { format: "directory" },
});
