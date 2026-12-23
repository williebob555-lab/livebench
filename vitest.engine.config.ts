import { defineConfig } from 'vitest/config';

/** Tests that run circuits in the real simulation core. Build it first with `pnpm core`. */
export default defineConfig({
  test: { include: ['packages/*/src/**/*.engine.test.ts'], testTimeout: 30_000 },
});
