import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
      }),
    ],
    test: {
      setupFiles: ["./tests/apply-migrations.ts"],
      // Workerd surfaces DO-boundary throws of *expected* domain errors as
      // "unhandled" even when tests catch them via rejects.toThrow().
      // We suppress only those three known messages; any other unhandled
      // rejection still fails the suite.
      onUnhandledError(error) {
        const msg = String((error as { message?: string })?.message ?? error);
        const DOMAIN_ERRORS = ["BUSINESS_NOT_FOUND", "UNKNOWN_SERVICE", "SLOT_UNAVAILABLE"];
        if (DOMAIN_ERRORS.some((e) => msg.includes(e))) return false;
      },
    },
  };
});
