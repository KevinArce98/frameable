import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);
const port = 5231;
const baseURL = `http://127.0.0.1:${port}`;
const viewport = { width: 1280, height: 800 };
const needsDevToolsProtocol = 'touch.spec.ts';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport },
      testIgnore: needsDevToolsProtocol,
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport },
      testIgnore: needsDevToolsProtocol,
    },
  ],
  webServer: {
    command: `vite build && vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !isCI,
  },
});
