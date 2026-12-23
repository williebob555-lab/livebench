import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test',
  // Every test starts its own copy of the app.
  workers: process.env.CI ? 2 : 3,
  fullyParallel: true,
  timeout: 45_000,
  // Build machines have no graphics card, so everything takes longer there.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  reporter: 'list',
});
