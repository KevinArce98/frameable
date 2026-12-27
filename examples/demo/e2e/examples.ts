import { test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expect } from './editor';

export type ExamplesOptions = { examplesURL: string };

type Fixtures = ExamplesOptions & { openExample: (name: string) => Promise<Page> };

export const test = base.extend<Fixtures>({
  examplesURL: ['', { option: true }],
  openExample: async ({ page, examplesURL }, provide) => {
    const problems: string[] = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    await page.route('**/favicon.ico', route => route.fulfill({ body: '' }));
    await provide(async name => {
      await page.goto(`${examplesURL}/#${name}`);
      await expect(page.locator('nav [aria-current]')).toHaveText(name);
      return page;
    });
    expect(problems).toEqual([]);
  },
});
