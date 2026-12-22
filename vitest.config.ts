import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.{ts,tsx}', 'apps/*/src/**/*.test.{ts,tsx}'],
    // These need the simulation core: `pnpm core`, then `pnpm test:engine`.
    exclude: [...configDefaults.exclude, '**/*.engine.test.ts'],
  },
});
