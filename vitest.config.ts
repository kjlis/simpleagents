import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // vitest-pool-workers loads .dev.vars, which may hold real
            // Turnstile credentials for local dev. Force them off in tests
            // so behavior never depends on developer machine state and
            // tests never hit the live siteverify endpoint.
            TURNSTILE_SECRET: "",
            TURNSTILE_SITE_KEY: "",
          },
        },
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
