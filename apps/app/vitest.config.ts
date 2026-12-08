import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Apart from vite.config.ts, so tests skip the build-only plugins (service
// worker, security policy, Excalidraw fonts).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("src", import.meta.url)) } },
  test: { environment: "happy-dom", include: ["test/**/*.test.ts"] },
});
