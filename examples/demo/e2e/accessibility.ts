import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

const settled = (page: Page) =>
  page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map(({ finished }) => finished));
  });

export async function accessibilityProblems(page: Page, ignored?: string): Promise<string[]> {
  await settled(page);
  const axe = new AxeBuilder({ page }).options({
    preload: false,
    rules: { 'target-size': { enabled: true } },
  });
  if (ignored) axe.exclude(ignored);
  const { violations } = await axe.analyze();
  return violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => `${id} on ${target.join(' ')}: ${failureSummary}`)
  );
}
