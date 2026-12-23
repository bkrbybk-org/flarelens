import { defineConfig } from "vitest/config";

// Separate from vitest.config.ts so `npm test` never needs a browser or a build.
// Run with `npm run test:smoke`.
export default defineConfig({
	test: { include: ["tests/smoke/**/*.smoke.ts"], environment: "node", maxConcurrency: 4, testTimeout: 30_000, hookTimeout: 60_000 },
});
