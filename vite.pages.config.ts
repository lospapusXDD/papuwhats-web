// Build estático para GitHub Pages (la web se sirve desde la raíz del repo).
// Uso: ./build-pages.sh
import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  base: "./",
  publicDir: false,
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  plugins: [tailwindcss(), viteReact()],
  build: {
    outDir: "dist-pages",
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(__dirname, "pages-entry.html") },
  },
});
