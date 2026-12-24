import { defineConfig } from '@playwright/test';

const listening = /(listening|sound)\.spec\.ts/;
const bench = /(workspace|notepad|references)\.spec\.ts/;

export default defineConfig({
  testDir: 'test',
  // Every test starts its own copy of the app.
  // The Windows machine of GitHub draws so slowly that two at once miss their time.
  workers: process.env.CI ? (process.platform === 'win32' ? 1 : 2) : 3,
  fullyParallel: true,
  timeout: 45_000,
  // Build machines have no graphics card, so everything takes longer there.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  // One hiccup of a busy build machine does not cost a whole run. The report lists such tests as
  // flaky, and a test that is listed twice has to be repaired.
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  // All tests share one screen with one mouse pointer, which lands in another test's app whenever a
  // window closes. The ones that drag things around therefore run one after another. They
  // also share one set of virtual speakers, so the ones that listen run when the rest is quiet.
  projects: [
    { name: 'app', testIgnore: [listening, bench] },
    { name: 'bench', testMatch: bench, dependencies: ['app'], fullyParallel: false, workers: 1 },
    {
      name: 'listening',
      testMatch: listening,
      dependencies: ['bench'],
      fullyParallel: false,
      workers: 1,
    },
  ],
});
