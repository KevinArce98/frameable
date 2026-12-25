import { expect, shifted, test } from './editor';
import type { Editor } from './editor';

type ListId = 'pinned' | 'todo' | 'ideas';

const TOP_OF_COLUMNS = 164;
const LEFT_OF_IDEAS = 932;

const card = (editor: Editor, title: string) =>
  editor.page.getByRole('listitem', { name: title, exact: true });

async function titlesIn(editor: Editor, list: ListId): Promise<string[]> {
  const cards = await editor.page.locator('.board__card').evaluateAll(elements =>
    elements.map(element => ({
      title: element.textContent ?? '',
      x: parseFloat((element as HTMLElement).style.left),
      y: parseFloat((element as HTMLElement).style.top),
    }))
  );
  const listAt = (x: number, y: number): ListId => {
    if (y < TOP_OF_COLUMNS) return 'pinned';
    return x < LEFT_OF_IDEAS ? 'todo' : 'ideas';
  };
  return cards
    .filter(({ x, y }) => listAt(x, y) === list)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(({ title }) => title);
}

const slidingCards = (editor: Editor) =>
  editor.page
    .locator('.board__card')
    .evaluateAll(cards => cards.filter(element => element.getAnimations().length > 0).length);

async function expectTitles(editor: Editor, list: ListId, titles: string[]) {
  await expect.poll(() => titlesIn(editor, list)).toEqual(titles);
  await expect.poll(() => slidingCards(editor)).toBe(0);
}

test.beforeEach(async ({ editor }) => {
  await editor.turnOn('Sortable board');
  await expect(card(editor, 'Write docs')).toBeVisible();
});

test('reorders a list with the pointer under zoom', async ({ editor }) => {
  expect((await editor.viewport()).zoom).toBeLessThan(1);
  const from = await editor.centerOf(card(editor, 'Write docs'));
  const to = await editor.centerOf(card(editor, 'Fix zoom'));
  await editor.press(from);
  await editor.moveTo(shifted(to, 0, 4));
  await expectTitles(editor, 'todo', ['Fix zoom', 'Write docs', 'Ship it']);
  await editor.release();
  await expectTitles(editor, 'todo', ['Fix zoom', 'Write docs', 'Ship it']);
  await expect(editor.status).toContainText('Write docs dropped, position 2 of 3 in To do');
  await expect(editor.log).toHaveCount(2);
  await expect(card(editor, 'Write docs')).toBeFocused();
});

test('moves a card between a column, a grid and a row', async ({ editor }) => {
  const plugins = await editor.centerOf(card(editor, 'Plugins'));
  await editor.drag(await editor.centerOf(card(editor, 'Ship it')), shifted(plugins, -6, 0));
  await expectTitles(editor, 'todo', ['Write docs', 'Fix zoom']);
  await expectTitles(editor, 'ideas', ['Dark mode', 'Ship it', 'Plugins', 'Templates']);
  const roadmap = await editor.centerOf(card(editor, 'Roadmap'));
  await editor.drag(await editor.centerOf(card(editor, 'Ship it')), shifted(roadmap, 60, 0));
  await expectTitles(editor, 'pinned', ['Roadmap', 'Ship it']);
  await expectTitles(editor, 'ideas', ['Dark mode', 'Plugins', 'Templates']);
});

test('Escape puts a dragged card back', async ({ editor, page }) => {
  await editor.press(await editor.centerOf(card(editor, 'Fix zoom')));
  await editor.moveTo(await editor.centerOf(card(editor, 'Roadmap')));
  await expectTitles(editor, 'todo', ['Write docs', 'Ship it']);
  await page.keyboard.press('Escape');
  await expectTitles(editor, 'todo', ['Write docs', 'Fix zoom', 'Ship it']);
  await editor.expectSelection('card');
  await editor.release();
  await expectTitles(editor, 'pinned', ['Roadmap']);
  await expect(editor.log.first()).toContainText('cancel');
});

test('sorts with the keyboard and tells what happens', async ({ editor, page }) => {
  await card(editor, 'Write docs').focus();
  await page.keyboard.press('Enter');
  await expect(editor.status).toContainText('Write docs picked up, position 1 of 3 in To do');
  await page.keyboard.press('ArrowDown');
  await expect(editor.status).toContainText('position 2 of 3 in To do');
  await page.keyboard.press('ArrowRight');
  await expectTitles(editor, 'ideas', ['Write docs', 'Dark mode', 'Plugins', 'Templates']);
  await page.keyboard.press('ArrowDown');
  await expectTitles(editor, 'ideas', ['Dark mode', 'Plugins', 'Write docs', 'Templates']);
  await page.keyboard.press('ArrowRight');
  await expect(editor.status).toContainText('position 4 of 4 in Ideas');
  await page.keyboard.press('Enter');
  await expect(editor.status).toContainText('Write docs dropped, position 4 of 4 in Ideas');
  await expect(card(editor, 'Write docs')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expectTitles(editor, 'ideas', ['Dark mode', 'Plugins', 'Templates', 'Write docs']);
});
