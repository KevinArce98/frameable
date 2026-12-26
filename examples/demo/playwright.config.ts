import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);
const host = '127.0.0.1';
const baseURL = `http://${host}:5231`;
const examplesURL = `http://${host}:5232`;
const viewport = { width: 1280, height: 800 };
const needsRealTouch = /examples\.touch\.spec\.ts/;
const phoneTests = /phone\.spec\.ts/;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  failOnFlakyTests: isCI,
  reporter: isCI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport },
      testIgnore: phoneTests,
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport },
      testIgnore: [needsRealTouch, phoneTests],
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport },
      testIgnore: [needsRealTouch, phoneTests],
    },
    { name: 'phone-chromium', use: devices['Pixel 7'], testMatch: phoneTests },
    { name: 'phone-webkit', use: devices['iPhone 15'], testMatch: phoneTests },
  ],
  webServer: [
    {
      command: `vite --host ${host} --port 5231 --strictPort`,
      url: baseURL,
      reuseExistingServer: !isCI,
    },
    {
      command: `vite build && vite preview --host ${host} --port 5232 --strictPort`,
      cwd: '../react',
      url: examplesURL,
      reuseExistingServer: !isCI,
    },
  ],
});
