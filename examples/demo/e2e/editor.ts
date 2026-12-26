import { test as base, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Frame, Handle, Point, Viewport } from 'frameable-core';

export { expect };

export type LayerId = 'card' | 'image' | 'note' | `layer-${number}`;

export type FieldName = 'x' | 'y' | 'width' | 'height' | 'rotation' | 'skewX' | 'skewY';

export const LAYERS = ['card', 'image', 'note'] as const satisfies readonly LayerId[];

const FONTS = /fonts\.(googleapis|gstatic)\.com/;

export const shifted = ({ x, y }: Point, dx: number, dy: number): Point => ({
  x: x + dx,
  y: y + dy,
});

export class Editor {
  readonly surface: Locator;
  readonly outline: Locator;
  readonly status: Locator;
  readonly guides: Locator;
  readonly active: Locator;
  readonly log: Locator;

  constructor(readonly page: Page) {
    this.surface = page.locator('.canvas');
    this.outline = page.locator('.frameable-transformer');
    this.status = page.getByRole('status');
    this.guides = page.locator('.frameable-guide');
    this.active = page.locator('.layer[data-active="true"]');
    this.log = page.locator('.log li');
  }

  async open() {
    await this.page.route(FONTS, route => route.fulfill({ contentType: 'text/css', body: '' }));
    await this.page.goto('/?on=');
    await expect(this.layer('note')).toBeVisible();
  }

  layer(id: LayerId): Locator {
    return this.page.locator(`[data-frameable-item="${id}"]`);
  }

  handle(name: Handle): Locator {
    return this.page.locator(`.frameable-handle--${name}`);
  }

  field(name: FieldName): Locator {
    return this.page.locator(`input[name="${name}"]`);
  }

  toggle(label: string): Locator {
    return this.page.getByRole('checkbox', { name: label });
  }

  button(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  async turnOn(label: string) {
    await this.page.locator('.toggle', { hasText: label }).click();
    await expect(this.toggle(label)).toBeChecked();
  }

  async frame(id: LayerId): Promise<Frame> {
    return this.layer(id).evaluate(element => {
      const { left, top, width, height, transform } = (element as HTMLElement).style;
      return {
        x: parseFloat(left),
        y: parseFloat(top),
        width: parseFloat(width),
        height: parseFloat(height),
        rotation: Number(/rotate\(([^)]+)deg\)/.exec(transform)?.[1] ?? 0),
      };
    });
  }

  async frames(): Promise<Record<(typeof LAYERS)[number], Frame>> {
    const [card, image, note] = await Promise.all([
      this.frame('card'),
      this.frame('image'),
      this.frame('note'),
    ]);
    return { card, image, note };
  }

  async viewport(): Promise<Required<Viewport>> {
    return this.page.locator('.viewport').evaluate(element => {
      const { a: zoom, e: x, f: y } = new DOMMatrix((element as HTMLElement).style.transform);
      return { zoom, pan: { x, y } };
    });
  }

  async selection(): Promise<string[]> {
    return this.page
      .locator('.layer[data-selected="true"]')
      .evaluateAll(layers => layers.map(layer => layer.getAttribute('data-frameable-item') ?? ''));
  }

  async expectSelection(...ids: LayerId[]) {
    await expect.poll(() => this.selection()).toEqual(ids);
  }

  async centerOf(locator: Locator): Promise<Point> {
    const box = await locator.boundingBox();
    if (!box) throw new Error('The element is not visible');
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  }

  async click({ x, y }: Point) {
    await this.page.mouse.click(x, y);
  }

  async clickLayer(id: LayerId, ...modifiers: 'Shift'[]) {
    for (const modifier of modifiers) await this.page.keyboard.down(modifier);
    await this.click(await this.centerOf(this.layer(id)));
    for (const modifier of modifiers) await this.page.keyboard.up(modifier);
  }

  async selectAll() {
    await this.clickLayer('image', 'Shift');
    await this.clickLayer('note', 'Shift');
    await this.expectSelection('card', 'image', 'note');
  }

  async press(point: Point, button: 'left' | 'middle' = 'left') {
    await this.page.mouse.move(point.x, point.y);
    await this.page.mouse.down({ button });
  }

  async moveTo(point: Point) {
    await this.page.mouse.move(point.x, point.y, { steps: 10 });
  }

  async release(button: 'left' | 'middle' = 'left') {
    await this.page.mouse.up({ button });
  }

  async drag(from: Point, to: Point, modifier?: 'Alt' | 'Shift') {
    if (modifier) await this.page.keyboard.down(modifier);
    await this.press(from);
    await this.moveTo(to);
    await this.release();
    if (modifier) await this.page.keyboard.up(modifier);
    await expect(this.active).toHaveCount(0);
  }

  async setField(name: FieldName, value: number) {
    await this.field(name).fill(String(value));
    await this.field(name).press('Enter');
    await expect(this.field(name)).toHaveValue(String(value));
  }
}

export const test = base.extend<{ editor: Editor }>({
  editor: async ({ page }, provide) => {
    const problems: string[] = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    const editor = new Editor(page);
    await editor.open();
    await provide(editor);
    expect(problems).toEqual([]);
  },
});
