/**
 * Test setup for the Window Care Assessment tool.
 *
 * Deliberately NOT the Astro/Cloudflare test environment: everything under
 * test here is either a pure module or a route handler that is called with a
 * plain Request, so plain Node is enough and the suite stays fast enough to
 * run on every change. The `cloudflare:workers` import is reached only through
 * src/lib/wca/env.ts, which the route tests mock.
 */
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
