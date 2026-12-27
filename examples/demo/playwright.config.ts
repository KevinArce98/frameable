import { defineConfig, devices } from '@playwright/test';
import type { ExamplesOptions } from './e2e/examples';

const isCI = Boolean(process.env.CI);
const host = '127.0.0.1';
const baseURL = `http://${host}:5231`;
const examplesURLs = { react: `http://${host}:5232`, vue: `http://${host}:5233` };
const viewport = { width: 1280, height: 800 };
const exampleTests = /examples(\.touch)?\.spec\.ts/;
const needsRealTouch = /examples\.touch\.spec\.ts/;
const phoneTests = /phone\.spec\.ts/;

const browsers = [
  { name: 'chromium', device: devices['Desktop Chrome'], ignored: [] },
  { name: 'firefox', device: devices['Desktop Firefox'], ignored: [needsRealTouch] },
  { name: 'webkit', device: devices['Desktop Safari'], ignored: [needsRealTouch] },
];

const serverOfExamples = (framework: keyof typeof examplesURLs) => {
  const url = examplesURLs[framework];
  const { port } = new URL(url);
  return {
    command: `vite build && vite preview --host ${host} --port ${port} --strictPort`,
    cwd: `../${framework}`,
    url,
    reuseExistingServer: !isCI,
  };
};

export default defineConfig<ExamplesOptions>({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  failOnFlakyTests: isCI,
  reporter: isCI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    ...browsers.flatMap(({ name, device, ignored }) => [
      {
        name,
        use: { ...device, viewport, examplesURL: examplesURLs.react },
        testIgnore: [phoneTests, ...ignored],
      },
      {
        name: `vue-${name}`,
        use: { ...device, viewport, examplesURL: examplesURLs.vue },
        testMatch: exampleTests,
        testIgnore: ignored,
      },
    ]),
    { name: 'phone-chromium', use: devices['Pixel 7'], testMatch: phoneTests },
    { name: 'phone-webkit', use: devices['iPhone 15'], testMatch: phoneTests },
  ],
  webServer: [
    {
      command: `vite --host ${host} --port 5231 --strictPort`,
      url: baseURL,
      reuseExistingServer: !isCI,
    },
    serverOfExamples('react'),
    serverOfExamples('vue'),
  ],
});
