import { test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expect } from './editor';

const EXAMPLES = 'http://127.0.0.1:5232';

export const test = base.extend<{ openExample: (name: string) => Promise<Page> }>({
  openExample: async ({ page }, provide) => {
    const problems: string[] = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    await page.route('**/favicon.ico', route => route.fulfill({ body: '' }));
    await provide(async name => {
      await page.goto(`${EXAMPLES}/#${name}`);
      await expect(page.locator('nav [aria-current]')).toHaveText(name);
      return page;
    });
    expect(problems).toEqual([]);
  },
});
