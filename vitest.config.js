import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.spec.js"],
    server: { deps: { inline: ["quasar"] } },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      quasar: fileURLToPath(
        new URL("./node_modules/quasar/dist/quasar.client.js", import.meta.url),
      ),
    },
  },
});
