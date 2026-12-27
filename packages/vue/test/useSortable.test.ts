import { TransitionGroup, defineComponent, h, nextTick, ref } from 'vue';
import type { Component } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { createSurface } from 'frameable-interactions';
import { arrangeFrames, useSortable } from '../src';
import type { SortTransaction, SortableList, UseSortableOptions, UseSortableResult } from '../src';
import { attach, key, nextFrame, phasesOf, pointer } from './helpers';

type Card = { id: string };

const column = (x: number) => ({ x, y: 0, width: 100, height: 200, rotation: 0 });
const cards = (ids: string): Card[] => [...ids].map(id => ({ id }));

function setup(
  options: Partial<Pick<UseSortableOptions<Card>, 'disabled'>> = {},
  container: Component | string = 'ul'
) {
  const lists = ref<SortableList<Card>[]>([
    { id: 'todo', items: cards('abc'), frame: column(0) },
    { id: 'done', items: cards('d'), frame: column(200) },
  ]);
  const onTransaction = vi.fn<(transaction: SortTransaction<Card>) => void>();
  const result = {} as UseSortableResult<Card>;
  const surface = createSurface({
    element: () => document.createElement('div'),
    viewport: () => ({ zoom: 2 }),
  });
  const getFrame = (card: Card) => {
    for (const { items, frame } of lists.value) {
      const sizes = items.map(() => ({ width: 100, height: 40 }));
      const index = items.findIndex(({ id }) => id === card.id);
      const found = arrangeFrames(sizes, { x: frame?.x ?? 0, gap: 10 })[index];
      if (found) return found;
    }
    return column(0);
  };
  const wrapper = attach(
    defineComponent(() => {
      Object.assign(
        result,
        useSortable<Card>({
          lists,
          getFrame,
          surface,
          onTransaction,
          onChange: next => {
            lists.value = next;
          },
          ...options,
        })
      );
      return () =>
        lists.value.map(({ id: list, items }) => {
          const children = () =>
            items.map(card => h('li', { key: card.id, ...result.getItemProps(card) }, card.id));
          return typeof container === 'string'
            ? h(container, { key: list }, children())
            : h(container, { key: list }, children);
        });
    })
  );
  return {
    wrapper,
    result,
    onTransaction,
    item: (id: string) =>
      wrapper.get<HTMLElement>(`[data-frameable-sortable="${id}"]`).element as HTMLElement,
    order: () => lists.value.map(({ items }) => items.map(({ id }) => id).join('')).join('|'),
  };
}

describe('useSortable', () => {
  it('drags an item to another list', async () => {
    const { item, order, result, onTransaction } = setup();
    pointer(item('b'), 'down', 100, 140);
    pointer(item('b'), 'move', 500, 160);
    await nextFrame();
    expect(order()).toBe('ac|db');
    expect(result.activeId.value).toBe('b');
    expect(result.transaction.value).toMatchObject({ phase: 'update', itemId: 'b' });
    expect(result.draggedFrame.value).toMatchObject({ x: 200, y: 60 });
    expect(item('b').dataset['frameableSorting']).toBe('');
    pointer(window, 'up', 500, 160);
    await nextFrame();
    expect(result.draggedFrame.value).toBeNull();
    expect(phasesOf(onTransaction)).toEqual(['start', 'update', 'end']);
    expect(document.activeElement).toBe(item('b'));
  });

  it('moves an item with the keyboard and keeps its focus', async () => {
    const { item, order } = setup();
    item('a').focus();
    key(item('a'), 'Enter');
    key(item('a'), 'ArrowRight');
    await nextFrame();
    expect(order()).toBe('bc|ad');
    expect(document.activeElement).toBe(item('a'));
    key(item('a'), 'Escape');
    expect(order()).toBe('abc|d');
  });

  it('puts the item back when it gets disabled', async () => {
    const disabled = ref(false);
    const { item, order, onTransaction } = setup({ disabled });
    pointer(item('a'), 'down', 0, 0);
    pointer(item('a'), 'move', 0, 200);
    await nextFrame();
    expect(order()).toBe('bca|d');
    disabled.value = true;
    await nextTick();
    expect(order()).toBe('abc|d');
    expect(phasesOf(onTransaction).at(-1)).toBe('cancel');
  });

  it('works with items inside a TransitionGroup', async () => {
    const { item, order } = setup({}, TransitionGroup);
    pointer(item('a'), 'down', 0, 0);
    pointer(item('a'), 'move', 0, 100);
    await nextFrame();
    pointer(window, 'up', 0, 100);
    expect(order()).toBe('bac|d');
  });
});
