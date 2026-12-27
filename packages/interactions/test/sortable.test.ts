import { afterEach, describe, expect, it, vi } from 'vitest';
import { arrangeFrames } from 'frameable-core';
import type { Frame, SortableList } from 'frameable-core';
import { createSortableController, createSurface, describeSort } from '../src';
import type { SortTransaction, SortableOptions } from '../src';
import { elementWith, key, nextFrame, pointer } from './helpers';

type Card = { id: string };
type Lists = SortableList<Card>[];

const cards = (ids: string): Card[] => [...ids].map(id => ({ id }));
const column = (x: number): Frame => ({ x, y: 0, width: 100, height: 200, rotation: 0 });

function setup(overrides: Partial<SortableOptions<Card>> = {}, zoom = 1) {
  let lists: Lists = [
    { id: 'todo', items: cards('abc'), frame: column(0), label: 'To do' },
    { id: 'done', items: cards('d'), frame: column(200) },
  ];
  let transaction: SortTransaction<Card> | null = null;
  const elements = new Map<string, HTMLElement>();
  const onChange = vi.fn<(next: Lists) => void>(next => {
    lists = next;
  });
  const onTransaction = vi.fn<(transaction: SortTransaction<Card>) => void>();
  const surface = createSurface({
    element: () => document.createElement('div'),
    viewport: () => ({ zoom }),
  });
  const getFrame = (card: Card): Frame => {
    for (const { items, frame } of lists) {
      const index = items.findIndex(({ id }) => id === card.id);
      const sizes = items.map(() => ({ width: 100, height: 40 }));
      const found = arrangeFrames(sizes, { x: frame?.x ?? 0, gap: 10 })[index];
      if (found) return found;
    }
    throw new Error(`No frame for ${card.id}`);
  };
  const controller = createSortableController<Card>({
    options: () => ({ lists, getFrame, onChange, onTransaction, ...overrides }),
    surface: () => surface,
    setState: next => {
      transaction = next;
    },
  });
  for (const card of cards('abcd')) {
    const element = elementWith({ pointerdown: event => controller.pointerDown(card, event) });
    element.tabIndex = 0;
    element.dataset.frameableSortable = card.id;
    element.addEventListener('keydown', event => controller.keyDown(card, event));
    element.addEventListener('blur', controller.blur);
    document.body.append(element);
    elements.set(card.id, element);
  }
  return {
    controller,
    element: (id: string) => elements.get(id) as HTMLElement,
    onChange,
    onTransaction,
    order: () => lists.map(({ items }) => items.map(({ id }) => id).join('')).join('|'),
    phases: () => onTransaction.mock.calls.map(([{ phase }]) => phase),
    setLists: (next: Lists) => {
      lists = next;
    },
    transaction: () => transaction,
  };
}

const press = (target: EventTarget, pressed: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key: pressed, bubbles: true, cancelable: true, ...init })
  );

describe('sorting with the pointer', () => {
  afterEach(() => document.body.replaceChildren());

  it('reorders while dragging, in the units of the surface', async () => {
    const { element, order, transaction, phases } = setup({}, 2);
    pointer(element('a'), 'down', 0, 0);
    expect(transaction()).toBeNull();
    pointer(element('a'), 'move', 0, 60);
    expect(transaction()).toMatchObject({ kind: 'sort', phase: 'start', itemId: 'a', frame: null });
    await nextFrame();
    expect(order()).toBe('bac|d');
    expect(transaction()?.frame).toMatchObject({ x: 0, y: 30 });
    pointer(element('a'), 'move', 0, 200);
    await nextFrame();
    expect(order()).toBe('bca|d');
    pointer(element('a'), 'up', 0, 200);
    expect(order()).toBe('bca|d');
    expect(transaction()).toBeNull();
    expect(phases()).toEqual(['start', 'update', 'update', 'end']);
  });

  it('moves an item to another list', async () => {
    const { element, order, onTransaction } = setup();
    pointer(element('b'), 'down', 50, 70);
    pointer(element('b'), 'move', 250, 90);
    await nextFrame();
    expect(order()).toBe('ac|db');
    pointer(element('b'), 'up', 250, 10);
    expect(order()).toBe('ac|bd');
    expect(onTransaction.mock.lastCall?.[0]).toMatchObject({
      phase: 'end',
      from: { list: 'todo', index: 1 },
      to: { list: 'done', index: 0 },
    });
  });

  it('only calls onChange when the order changes', async () => {
    const { element, onChange } = setup();
    pointer(element('a'), 'down', 0, 0);
    for (const y of [5, 10, 40, 45]) {
      pointer(element('a'), 'move', 0, y);
      await nextFrame();
    }
    pointer(element('a'), 'up', 0, 45);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('survives the removal of the pressed element', async () => {
    const { element, order } = setup();
    pointer(element('a'), 'down', 0, 0);
    element('a').remove();
    pointer(window, 'move', 200, 0);
    await nextFrame();
    pointer(window, 'up', 200, 0);
    expect(order()).toBe('bc|ad');
  });

  it('keeps Escape for itself while an item is dragged', () => {
    const { element } = setup();
    pointer(element('a'), 'down', 0, 0);
    expect(key(element('a'), 'Escape').defaultPrevented).toBe(true);
    expect(key(element('a'), 'Escape').defaultPrevented).toBe(false);
  });

  it.each(['Escape', 'cancel()', 'pointercancel'])('puts the item back on %s', async reason => {
    const { controller, element, order, phases } = setup();
    pointer(element('a'), 'down', 0, 0);
    pointer(element('a'), 'move', 200, 0);
    await nextFrame();
    expect(order()).toBe('bc|ad');
    if (reason === 'Escape') press(window, 'Escape');
    else if (reason === 'pointercancel') pointer(element('a'), 'cancel', 0, 0);
    else controller.cancel();
    expect(order()).toBe('abc|d');
    expect(phases().at(-1)).toBe('cancel');
  });

  it('keeps items that another person adds during the drag', async () => {
    const { element, order, setLists } = setup();
    pointer(element('a'), 'down', 0, 0);
    pointer(element('a'), 'move', 0, 50);
    await nextFrame();
    setLists([
      { id: 'todo', items: cards('bacx'), frame: column(0) },
      { id: 'done', items: cards('d'), frame: column(200) },
    ]);
    press(window, 'Escape');
    expect(order()).toBe('abcx|d');
  });

  it('stays quiet when the dragged item is removed during the drag', async () => {
    const { element, order, setLists } = setup();
    pointer(element('a'), 'down', 0, 0);
    setLists([
      { id: 'todo', items: cards('bc'), frame: column(0) },
      { id: 'done', items: cards('d'), frame: column(200) },
    ]);
    pointer(element('a'), 'move', 0, 50);
    await nextFrame();
    pointer(element('a'), 'up', 0, 50);
    expect(order()).toBe('bc|d');
  });

  it('changes nothing on a click', () => {
    const { element, onChange, onTransaction } = setup();
    pointer(element('a'), 'down', 0, 0);
    pointer(element('a'), 'up', 1, 1);
    expect(onChange).not.toHaveBeenCalled();
    expect(onTransaction).not.toHaveBeenCalled();
  });

  it('ignores interactive content, other buttons and everything while disabled', () => {
    const { element, transaction } = setup();
    const button = document.createElement('button');
    element('a').append(button);
    pointer(button, 'down', 0, 0);
    pointer(element('a'), 'down', 0, 0, { button: 2 });
    expect(transaction()).toBeNull();

    const disabled = setup({ disabled: true });
    pointer(disabled.element('a'), 'down', 0, 0);
    press(disabled.element('a'), 'Enter');
    expect(disabled.phases()).toEqual([]);
  });
});

describe('sorting with the keyboard', () => {
  afterEach(() => document.body.replaceChildren());

  it('lifts, moves and drops as one transaction', () => {
    const { element, order, phases, transaction } = setup();
    element('a').focus();
    press(element('a'), 'Enter');
    expect(transaction()).toMatchObject({ phase: 'start', source: 'keyboard' });
    press(element('a'), 'ArrowDown');
    expect(order()).toBe('bac|d');
    press(element('a'), 'ArrowRight');
    expect(order()).toBe('bc|da');
    press(element('a'), 'Enter');
    expect(transaction()).toBeNull();
    expect(phases()).toEqual(['start', 'update', 'update', 'end']);
    press(element('a'), 'ArrowUp');
    expect(order()).toBe('bc|da');
  });

  it('puts the item back on Escape without telling other listeners', () => {
    const { element, order, phases } = setup();
    const onEscape = vi.fn<() => void>();
    window.addEventListener('keydown', onEscape);
    element('c').focus();
    press(element('c'), 'Enter');
    onEscape.mockClear();
    press(element('c'), 'ArrowUp');
    press(element('c'), 'Escape');
    window.removeEventListener('keydown', onEscape);
    expect(order()).toBe('abc|d');
    expect(phases().at(-1)).toBe('cancel');
    expect(onEscape).not.toHaveBeenCalled();
  });

  it('drops the item where it is when the focus leaves', async () => {
    const { element, order, phases } = setup();
    element('a').focus();
    press(element('a'), 'Enter');
    press(element('a'), 'ArrowDown');
    await nextFrame();
    element('d').focus();
    expect(order()).toBe('bac|d');
    expect(phases().at(-1)).toBe('end');
  });

  it('keeps the focus on an item that moves in the document', async () => {
    const { controller, element, phases } = setup();
    element('a').focus();
    press(element('a'), 'Enter');
    press(element('a'), 'ArrowDown');
    document.body.append(element('a'));
    element('a').blur();
    await nextFrame();
    expect(document.activeElement).toBe(element('a'));
    expect(phases()).toEqual(['start', 'update']);
    controller.cancel();
  });

  it('does not send the focus to an item with the same id in another list', async () => {
    const other = setup();
    const { controller, element } = setup();
    element('a').focus();
    press(element('a'), 'Enter');
    press(element('a'), 'ArrowDown');
    document.body.append(element('a'));
    element('a').blur();
    await nextFrame();
    expect(document.activeElement).toBe(element('a'));
    expect(document.activeElement).not.toBe(other.element('a'));
    controller.cancel();
  });

  it('ends the keyboard move when a pointer drag starts', () => {
    const { element, phases } = setup();
    element('a').focus();
    press(element('a'), 'Enter');
    pointer(element('b'), 'down', 0, 0);
    pointer(element('b'), 'move', 0, 9);
    expect(phases()).toEqual(['start', 'end', 'start']);
  });

  it('ignores Enter from a control inside the item', () => {
    const { element, phases } = setup();
    const button = document.createElement('button');
    element('a').append(button);
    press(button, 'Enter');
    expect(phases()).toEqual([]);
  });
});

describe('describeSort', () => {
  afterEach(() => document.body.replaceChildren());

  it('describes a keyboard move for a live region', () => {
    const { element, onTransaction } = setup({ getLabel: ({ id }) => `Card ${id}` });
    element('a').focus();
    press(element('a'), 'Enter');
    press(element('a'), 'ArrowDown');
    press(element('a'), 'ArrowRight');
    press(element('a'), 'Enter');
    press(element('a'), 'Enter');
    press(element('a'), 'Escape');
    expect(onTransaction.mock.calls.map(([transaction]) => describeSort(transaction))).toEqual([
      'Card a picked up, position 1 of 3 in To do. Use the arrow keys, Enter to drop, Escape to cancel.',
      'position 2 of 3 in To do',
      'position 2 of 2 in done',
      'Card a dropped, position 2 of 2 in done',
      'Card a picked up, position 2 of 2 in done. Use the arrow keys, Enter to drop, Escape to cancel.',
      'Card a is back where it was',
    ]);
  });

  it('only describes the result of a pointer drag', async () => {
    const { element, onTransaction } = setup();
    pointer(element('a'), 'down', 0, 0);
    pointer(element('a'), 'move', 0, 50);
    await nextFrame();
    pointer(element('a'), 'up', 0, 50);
    expect(onTransaction.mock.calls.map(([transaction]) => describeSort(transaction))).toEqual([
      null,
      null,
      'a dropped, position 2 of 3 in To do',
    ]);
  });
});

it('brings an item that moves with the keyboard into view, unless the canvas pans', async () => {
  const { element: elementOf, controller } = setup();
  const element = elementOf('a');
  element.scrollIntoView = vi.fn<(options?: ScrollIntoViewOptions | boolean) => void>();
  element.focus();
  key(element, 'Enter');
  key(element, 'ArrowDown');
  await nextFrame();
  expect(element.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  controller.cancel();
});

describe('a place that does not take the item', () => {
  it('keeps the last place that did, and asks with the item and both positions', () => {
    const canDrop = vi.fn<NonNullable<SortableOptions<Card>['canDrop']>>(
      ({ to }) => to.list !== 'done'
    );
    const { element, order, onChange } = setup({ canDrop });
    pointer(element('a'), 'down', 0, 0);
    pointer(element('a'), 'move', 0, 55);
    pointer(element('a'), 'move', 200, 55);
    pointer(element('a'), 'up', 200, 55);
    expect(order()).toBe('abc|d');
    expect(onChange).not.toHaveBeenCalled();
    expect(canDrop).toHaveBeenCalledWith({
      item: { id: 'a' },
      from: { list: 'todo', index: 0 },
      to: { list: 'done', index: 1 },
    });
  });

  it('always takes an item back to where it came from', () => {
    const { element, order } = setup({ canDrop: ({ to }) => to.list === 'done' });
    pointer(element('a'), 'down', 0, 0);
    pointer(element('a'), 'move', 200, 0);
    pointer(element('a'), 'up', 0, 0);
    expect(order()).toBe('abc|d');
    press(element('a'), 'Enter');
    press(element('a'), 'ArrowRight');
    expect(order()).toBe('bc|ad');
    press(element('a'), 'ArrowLeft');
    expect(order()).toBe('abc|d');
    press(element('a'), 'Enter');
  });

  it('is passed over by the arrow keys', () => {
    const { element, order } = setup({ canDrop: ({ to }) => to.index !== 1 });
    press(element('a'), 'Enter');
    press(element('a'), 'ArrowDown');
    expect(order()).toBe('bca|d');
    press(element('a'), 'ArrowUp');
    expect(order()).toBe('abc|d');
  });

  it('leaves an item where it is when nothing takes it', () => {
    const { element, order, onChange } = setup({ canDrop: () => false });
    press(element('a'), 'Enter');
    press(element('a'), 'ArrowRight');
    press(element('a'), 'ArrowDown');
    expect(order()).toBe('abc|d');
    expect(onChange).not.toHaveBeenCalled();
    press(element('a'), 'Escape');
  });
});
