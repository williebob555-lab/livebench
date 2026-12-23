import { defineConfig } from '@playwright/test';

const listening = /(listening|sound)\.spec\.ts/;

export default defineConfig({
  testDir: 'test',
  // Every test starts its own copy of the app.
  workers: process.env.CI ? 2 : 3,
  fullyParallel: true,
  timeout: 45_000,
  // Build machines have no graphics card, so everything takes longer there.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  reporter: 'list',
  // All tests share one set of virtual speakers, so the ones that listen run when the rest is quiet.
  projects: [
    { name: 'app', testIgnore: listening },
    { name: 'listening', testMatch: listening, dependencies: ['app'], fullyParallel: false },
  ],
});
