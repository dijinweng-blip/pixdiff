import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: {
    target: "chrome120",
    rollupOptions: {
      input: { panel: "index.html", worker: "src/worker.ts" },
      output: { entryFileNames: "[name].js" },
    },
  },
});
