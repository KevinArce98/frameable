import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useRef, useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Surface, arrangeFrames, toStyle, useSortable } from '../src';
import type {
  SortTransaction,
  SortableList,
  SurfaceHandle,
  UseSortableOptions,
  UseSortableResult,
} from '../src';

type Card = { key: string; title: string };
type Lists = SortableList<Card>[];

const card = (key: string): Card => ({ key, title: `Card ${key}` });
const column = (x: number) => ({ x, y: 0, width: 100, height: 200, rotation: 0 });

const initial: Lists = [
  { id: 'todo', items: ['a', 'b', 'c'].map(card), frame: column(0) },
  { id: 'done', items: [card('d')], frame: column(200) },
];

const framesOf = (lists: Lists) =>
  new Map(
    lists.flatMap(({ items, frame }) =>
      arrangeFrames(
        items.map(() => ({ width: 100, height: 40 })),
        { x: frame?.x ?? 0, gap: 10 }
      ).map((itemFrame, index) => [items[index]?.key ?? '', itemFrame] as const)
    )
  );

function Board({
  expose,
  ...options
}: Partial<UseSortableOptions<Card>> & {
  expose: (result: UseSortableResult<Card>, lists: Lists) => void;
}) {
  const surface = useRef<SurfaceHandle>(null);
  const [lists, setLists] = useState(initial);
  const frames = framesOf(lists);
  const getFrame = ({ key }: Card) => frames.get(key) ?? column(0);
  const board = useSortable<Card>({
    ...options,
    lists,
    getFrame,
    getId: ({ key }) => key,
    getLabel: ({ title }) => title,
    onChange: setLists,
    surface,
  });
  expose(board, lists);
  return (
    <Surface ref={surface} viewport={{ zoom: 2 }}>
      {lists.map(({ id, items }) => (
        <ul key={id} data-testid={id}>
          {items.map(item => {
            const props = board.getItemProps(item);
            const isDragged = board.activeId === item.key;
            const frame = (isDragged && board.draggedFrame) || getFrame(item);
            return (
              <li key={item.key} {...props} style={{ ...toStyle(frame), ...props.style }}>
                {item.title}
              </li>
            );
          })}
        </ul>
      ))}
    </Surface>
  );
}

function setup(options: Partial<UseSortableOptions<Card>> = {}) {
  const current = {} as { result: UseSortableResult<Card>; lists: Lists };
  const onTransaction = vi.fn<(transaction: SortTransaction<Card>) => void>();
  const expose = (result: UseSortableResult<Card>, lists: Lists) =>
    Object.assign(current, { result, lists });
  const element = (next: Partial<UseSortableOptions<Card>>) => (
    <StrictMode>
      <Board onTransaction={onTransaction} {...options} {...next} expose={expose} />
    </StrictMode>
  );
  const view = render(element({}));
  return {
    ...view,
    change: (next: Partial<UseSortableOptions<Card>>) => view.rerender(element(next)),
    current,
    onTransaction,
    order: () => current.lists.map(({ items }) => items.map(({ key }) => key).join('')).join('|'),
  };
}

const item = (key: string) => screen.getByRole('listitem', { name: `Card ${key}` });

const pointer = (clientX: number, clientY: number) => ({
  pointerId: 1,
  button: 0,
  clientX,
  clientY,
});

const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

beforeAll(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});

describe('useSortable', () => {
  it('drags an item to another list and follows the pointer', async () => {
    const { current, order } = setup();
    fireEvent.pointerDown(item('b'), pointer(100, 140));
    fireEvent.pointerMove(item('b'), pointer(500, 160));
    await nextFrame();
    expect(order()).toBe('ac|db');
    expect(current.result.activeId).toBe('b');
    expect(item('b').style.left).toBe('200px');
    expect(item('b').style.top).toBe('60px');
    expect(item('b').dataset['frameableSorting']).toBe('');
    expect(screen.getByTestId('done').contains(item('b'))).toBe(true);
    fireEvent.pointerUp(window, pointer(500, 160));
    await nextFrame();
    expect(document.activeElement).toBe(item('b'));
    expect(current.result.activeId).toBeNull();
    expect(item('b').style.top).toBe('50px');
    expect(item('b').dataset['frameableSorting']).toBeUndefined();
  });

  it('moves an item between lists with the keyboard and keeps its focus', async () => {
    const { order, onTransaction } = setup();
    act(() => item('a').focus());
    fireEvent.keyDown(item('a'), { key: 'Enter' });
    fireEvent.keyDown(item('a'), { key: 'ArrowRight' });
    await nextFrame();
    expect(order()).toBe('bc|ad');
    expect(document.activeElement).toBe(item('a'));
    fireEvent.keyDown(item('a'), { key: 'ArrowDown' });
    fireEvent.keyDown(item('a'), { key: 'Enter' });
    await nextFrame();
    expect(order()).toBe('bc|da');
    expect(document.activeElement).toBe(item('a'));
    expect(onTransaction.mock.calls.map(([{ phase }]) => phase)).toEqual([
      'start',
      'update',
      'update',
      'end',
    ]);
  });

  it('puts the item back when it gets disabled', async () => {
    const { change, order, onTransaction } = setup();
    fireEvent.pointerDown(item('a'), pointer(0, 0));
    fireEvent.pointerMove(item('a'), pointer(0, 200));
    await nextFrame();
    expect(order()).toBe('bca|d');
    change({ disabled: true });
    expect(order()).toBe('abc|d');
    expect(onTransaction.mock.lastCall?.[0].phase).toBe('cancel');
  });
});
