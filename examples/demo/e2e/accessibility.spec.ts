import { SCENARIOS } from '../src/scenarios';
import { accessibilityProblems } from './accessibility';
import { expect, test } from './editor';

const EVERY_SCENARIO = `/?on=${SCENARIOS.map(({ id }) => id).join(',')}`;
const ZOOMED_CONTENT = '.layer__body';

test('axe finds nothing wrong while layers are selected and drawn', async ({ editor, page }) => {
  expect(await accessibilityProblems(page)).toEqual([]);
  await editor.selectAll();
  expect(await accessibilityProblems(page)).toEqual([]);
  await editor.button('Draw a shape').click();
  expect(await accessibilityProblems(page)).toEqual([]);
});

test('axe finds nothing wrong with every scenario on', async ({ editor, page }) => {
  await page.goto(EVERY_SCENARIO);
  await expect(editor.layer('note')).toBeVisible();
  expect(await accessibilityProblems(page)).toEqual([]);
  await page.locator('[data-frameable-sortable]').first().press('Enter');
  await expect(page.locator('[data-frameable-sorting]')).toHaveCount(1);
  expect(await accessibilityProblems(page)).toEqual([]);
});

test('axe finds nothing wrong on a narrow screen', async ({ editor, page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(EVERY_SCENARIO);
  await expect(editor.layer('note')).toBeVisible();
  expect(await accessibilityProblems(page, ZOOMED_CONTENT)).toEqual([]);
});
