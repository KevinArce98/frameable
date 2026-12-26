import { describe, expect, it } from 'vitest';
import { arrangeFrames, moveItem, nextSortPosition, sortPositionAt, sortTargets } from '../src';
import type { Frame, SortDirection, SortPosition, SortableList } from '../src';

const lists: SortableList<string>[] = [
  { id: 'todo', items: ['a', 'b', 'c'] },
  { id: 'done', items: ['d'] },
];

const itemsOf = (result: SortableList<string>[]) =>
  Object.fromEntries(result.map(({ id, items }) => [id, items.join('')]));

const size = { width: 100, height: 40 };

function targetsFor(
  columns: Record<string, { count: number; frame: Frame; direction?: SortDirection }>
) {
  const frames = new Map<string, Frame>();
  const entries = Object.entries(columns).map(([id, { count, frame, direction = 'vertical' }]) => {
    const perRow = { vertical: 1, horizontal: Infinity, grid: 2 }[direction];
    const items = Array.from({ length: count }, (_, index) => `${id}${index}`);
    arrangeFrames(
      items.map(() => size),
      { x: frame.x, y: frame.y, columns: perRow, gap: 10 }
    ).forEach((itemFrame, index) => frames.set(items[index] ?? '', itemFrame));
    return { id, items, frame, direction };
  });
  return sortTargets(entries, item => frames.get(item) ?? { ...size, x: 0, y: 0, rotation: 0 });
}

const column = (x: number): Frame => ({ x, y: 0, width: 100, height: 300, rotation: 0 });
const fromTodo: SortPosition = { list: 'todo', index: 0 };

describe('moveItem', () => {
  it('reorders inside one list', () => {
    const first = { list: 'todo', index: 0 };
    const last = { list: 'todo', index: 2 };
    expect(itemsOf(moveItem(lists, first, last))).toEqual({ todo: 'bca', done: 'd' });
    expect(itemsOf(moveItem(lists, last, first))).toEqual({ todo: 'cab', done: 'd' });
  });

  it('moves an item to another list and keeps the lists it does not touch', () => {
    const more = [...lists, { id: 'later', items: ['e'] }];
    const next = moveItem(more, { list: 'todo', index: 1 }, { list: 'done', index: 1 });
    expect(itemsOf(next)).toEqual({ todo: 'ac', done: 'db', later: 'e' });
    expect(next[2]).toBe(more[2]);
    expect(lists[0]?.items).toEqual(['a', 'b', 'c']);
  });

  it('changes nothing for an item or a list that does not exist', () => {
    const missing = { list: 'nope', index: 0 };
    expect(moveItem(lists, missing, fromTodo)).toEqual(lists);
    expect(moveItem(lists, fromTodo, missing)).toEqual(lists);
    expect(moveItem(lists, { list: 'done', index: 5 }, fromTodo)).toEqual(lists);
  });
});

describe('sortPositionAt', () => {
  const targets = targetsFor({
    todo: { count: 3, frame: column(0) },
    done: { count: 2, frame: column(200) },
    empty: { count: 0, frame: column(400) },
  });

  it('picks the closest slot of its own list', () => {
    expect(sortPositionAt({ x: 50, y: 20 }, targets, fromTodo).index).toBe(0);
    expect(sortPositionAt({ x: 50, y: 60 }, targets, fromTodo).index).toBe(1);
    expect(sortPositionAt({ x: 50, y: 900 }, targets, fromTodo).index).toBe(2);
  });

  it('goes before or after the closest item of another list', () => {
    const at = (y: number) => sortPositionAt({ x: 250, y }, targets, fromTodo);
    expect(at(10)).toEqual({ list: 'done', index: 0 });
    expect(at(30)).toEqual({ list: 'done', index: 1 });
    expect(at(250)).toEqual({ list: 'done', index: 2 });
  });

  it('enters an empty list', () => {
    expect(sortPositionAt({ x: 420, y: 100 }, targets, fromTodo)).toEqual({
      list: 'empty',
      index: 0,
    });
  });

  it('uses the closest list outside of every list', () => {
    expect(sortPositionAt({ x: 160, y: 20 }, targets, fromTodo).list).toBe('done');
    expect(sortPositionAt({ x: 140, y: 20 }, targets, fromTodo).list).toBe('todo');
  });

  it('stays in place without any list', () => {
    expect(sortPositionAt({ x: 0, y: 0 }, [], fromTodo)).toBe(fromTodo);
  });

  it('reads a horizontal list along its axis only', () => {
    const row = targetsFor({
      todo: { count: 3, direction: 'horizontal', frame: { ...column(0), width: 320, height: 40 } },
    });
    expect(sortPositionAt({ x: 165, y: 400 }, row, fromTodo).index).toBe(1);
  });

  it('reads a grid in both axes', () => {
    const grid = targetsFor({
      todo: { count: 4, direction: 'grid', frame: { ...column(0), width: 210 } },
      done: { count: 3, direction: 'grid', frame: { ...column(400), width: 210 } },
    });
    expect(sortPositionAt({ x: 160, y: 70 }, grid, fromTodo).index).toBe(3);
    expect(sortPositionAt({ x: 480, y: 20 }, grid, fromTodo)).toEqual({ list: 'done', index: 1 });
    expect(sortPositionAt({ x: 480, y: 250 }, grid, fromTodo)).toEqual({ list: 'done', index: 3 });
  });

  it('works in the axes of a rotated list', () => {
    const list: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 90 };
    const rotated = sortTargets([{ id: 'todo', items: [25, -25], frame: list }], x => ({
      x: x + 25,
      y: 25,
      width: 50,
      height: 50,
      rotation: 0,
    }));
    expect(sortPositionAt({ x: 90, y: 50 }, rotated, fromTodo).index).toBe(0);
    expect(sortPositionAt({ x: 10, y: 50 }, rotated, fromTodo).index).toBe(1);
  });

  it('measures a list without a frame by its items, and skips it while empty', () => {
    const frames = arrangeFrames([size, size], { x: 500, gap: 10 });
    const measured = sortTargets(
      [
        { id: 'todo', items: [0, 1] },
        { id: 'empty', items: [] },
      ],
      index => frames[index] ?? column(0)
    );
    expect(measured.map(({ id }) => id)).toEqual(['todo']);
    expect(measured[0]?.frame).toEqual({ x: 500, y: 0, width: 100, height: 90, rotation: 0 });
  });
});

describe('nextSortPosition', () => {
  const up = { x: 0, y: -1 };
  const down = { x: 0, y: 1 };
  const left = { x: -1, y: 0 };
  const right = { x: 1, y: 0 };

  it('steps along the list and stops at its ends', () => {
    const targets = targetsFor({ todo: { count: 3, frame: column(0) } });
    const at = (index: number) => ({ list: 'todo', index });
    expect(nextSortPosition(down, targets, at(0), fromTodo)).toEqual(at(1));
    expect(nextSortPosition(up, targets, at(1), fromTodo)).toEqual(at(0));
    expect(nextSortPosition(up, targets, at(0), fromTodo)).toEqual(at(0));
    expect(nextSortPosition(down, targets, at(2), fromTodo)).toEqual(at(2));
    expect(nextSortPosition(right, targets, at(1), fromTodo)).toEqual(at(1));
  });

  it('goes sideways to the closest column and keeps the row it can', () => {
    const targets = targetsFor({
      todo: { count: 3, frame: column(0) },
      done: { count: 1, frame: column(200) },
      later: { count: 3, frame: column(400) },
    });
    const from = { list: 'todo', index: 2 };
    const inDone = nextSortPosition(right, targets, from, from);
    expect(inDone).toEqual({ list: 'done', index: 1 });
    expect(nextSortPosition(right, targets, inDone, from)).toEqual({ list: 'later', index: 1 });
    expect(nextSortPosition(left, targets, inDone, from)).toEqual({ list: 'todo', index: 1 });
    expect(nextSortPosition(down, targets, inDone, from)).toEqual(inDone);
  });

  it('continues in the next stacked list past the end', () => {
    const targets = targetsFor({
      top: { count: 2, frame: { ...column(0), height: 90 } },
      bottom: { count: 2, frame: { ...column(0), y: 200, height: 90 } },
    });
    const from = { list: 'top', index: 1 };
    const below = nextSortPosition(down, targets, from, from);
    expect(below).toEqual({ list: 'bottom', index: 0 });
    expect(nextSortPosition(up, targets, below, from)).toEqual(from);
  });

  it('moves by rows and by items in a grid', () => {
    const targets = targetsFor({
      todo: { count: 5, direction: 'grid', frame: { ...column(0), width: 210 } },
    });
    const at = (index: number) => ({ list: 'todo', index });
    expect(nextSortPosition(down, targets, at(1), fromTodo)).toEqual(at(3));
    expect(nextSortPosition(up, targets, at(4), fromTodo)).toEqual(at(2));
    expect(nextSortPosition(right, targets, at(1), fromTodo)).toEqual(at(2));
    expect(nextSortPosition(down, targets, at(4), fromTodo)).toEqual(at(4));
  });

  it('stays in place in a list it does not know', () => {
    expect(nextSortPosition(down, [], fromTodo, fromTodo)).toBe(fromTodo);
  });
});

describe('arrangeFrames', () => {
  const sizes = [
    { width: 100, height: 40 },
    { width: 60, height: 80 },
    { width: 80, height: 20 },
  ];
  const origins = (frames: Frame[]) => frames.map(({ x, y }) => [x, y]);

  it('stacks a column by default', () => {
    const frames = arrangeFrames(sizes, { x: 10, y: 20, gap: 5 });
    expect(frames[1]).toEqual({ x: 10, y: 65, width: 60, height: 80, rotation: 0 });
    expect(origins(frames)).toEqual([
      [10, 20],
      [10, 65],
      [10, 150],
    ]);
  });

  it('lays out a row with endless columns', () => {
    expect(origins(arrangeFrames(sizes, { columns: Infinity, gap: 5 }))).toEqual([
      [0, 0],
      [105, 0],
      [170, 0],
    ]);
  });

  it('gives each grid column and row the size of its largest item', () => {
    expect(origins(arrangeFrames(sizes, { columns: 2 }))).toEqual([
      [0, 0],
      [100, 0],
      [0, 80],
    ]);
  });

  it('returns nothing for nothing', () => {
    expect(arrangeFrames([])).toEqual([]);
  });
});

describe('items of different sizes', () => {
  const stack = (heights: number[]) => {
    const items = heights.map((height, id) => ({ id, size: { width: 100, height } }));
    const frames = arrangeFrames(
      items.map(item => item.size),
      { gap: 8 }
    );
    const targets = sortTargets([{ id: 'list', items }], ({ id }) => frames[id] ?? unused);
    return (index: number, moved: number) => {
      const { x, y, width, height } = frames[index] ?? unused;
      const point = { x: x + width / 2, y: y + height / 2 + moved };
      return sortPositionAt(point, targets, { list: 'list', index }).index;
    };
  };
  const unused: Frame = { x: 0, y: 0, width: 0, height: 0, rotation: 0 };

  it('swaps when the item is half way to its new place', () => {
    const drop = stack([40, 400, 40]);
    expect([drop(1, -23), drop(1, -25)]).toEqual([1, 0]);
    expect([drop(0, 203), drop(0, 205)]).toEqual([0, 1]);
    expect([drop(0, 431), drop(0, 433)]).toEqual([1, 2]);
    expect([drop(2, -203), drop(2, -205)]).toEqual([2, 1]);
  });
});

describe('lists that run the other way', () => {
  const row = (xs: number[], extra: Partial<SortableList<number>> = {}) =>
    sortTargets([{ id: 'row', items: xs, direction: 'horizontal', ...extra }], x => ({
      x,
      y: 0,
      width: 20,
      height: 20,
      rotation: 0,
    }));
  const from = { list: 'other', index: 0 };

  it('counts from the right when the first item is there', () => {
    const targets = row([200, 100, 0]);
    expect(sortPositionAt({ x: 215, y: 10 }, targets, from)).toEqual({ list: 'row', index: 0 });
    expect(sortPositionAt({ x: 150, y: 10 }, targets, from)).toEqual({ list: 'row', index: 1 });
    expect(sortPositionAt({ x: 5, y: 10 }, targets, from)).toEqual({ list: 'row', index: 3 });
    const current = { list: 'row', index: 1 };
    expect(nextSortPosition({ x: -1, y: 0 }, targets, current, current).index).toBe(2);
    expect(nextSortPosition({ x: 1, y: 0 }, targets, current, current).index).toBe(0);
  });

  it('needs to be told when one item does not show it', () => {
    const point = { x: 5, y: 10 };
    expect(sortPositionAt(point, row([0]), from).index).toBe(0);
    expect(sortPositionAt(point, row([0], { reversed: true }), from).index).toBe(1);
  });

  it('works for columns from the bottom and grids from the right', () => {
    const at = (x: number, y: number): Frame => ({ x, y, width: 20, height: 20, rotation: 0 });
    const upwards = sortTargets([{ id: 'up', items: [at(0, 100), at(0, 0)] }], item => item);
    expect(sortPositionAt({ x: 10, y: 118 }, upwards, from).index).toBe(0);
    const cells = [at(100, 0), at(0, 0), at(100, 50), at(0, 50)];
    const grid = sortTargets([{ id: 'grid', items: cells, direction: 'grid' }], item => item);
    expect(sortPositionAt({ x: 60, y: 10 }, grid, from).index).toBe(1);
    expect(sortPositionAt({ x: 2, y: 60 }, grid, from).index).toBe(4);
    const own = { list: 'grid', index: 0 };
    expect(nextSortPosition({ x: -1, y: 0 }, grid, own, own).index).toBe(1);
  });
});

it.each([0, -2, NaN, 0.5])('lays out one column for %s columns', columns => {
  const sizes = [1, 2].map(() => ({ width: 10, height: 10 }));
  expect(arrangeFrames(sizes, { columns })).toEqual(arrangeFrames(sizes));
  expect(arrangeFrames([...sizes, ...sizes], { columns: 2.7 })[2]).toMatchObject({ x: 0, y: 10 });
});

describe('the direction of a grid', () => {
  const cell = (x: number, y: number, width: number, height: number): Frame => ({
    x,
    y,
    width,
    height,
    rotation: 0,
  });
  const gridOf = (items: Frame[]) =>
    sortTargets([{ id: 'grid', items, direction: 'grid' }], item => item);
  const from = { list: 'other', index: 0 };

  it('does not depend on a wide item alone in the first row', () => {
    const targets = gridOf([cell(0, 0, 210, 40), cell(0, 50, 100, 40), cell(110, 50, 100, 40)]);
    const second = { list: 'grid', index: 1 };
    expect(nextSortPosition({ x: 1, y: 0 }, targets, second, second).index).toBe(2);
    expect(nextSortPosition({ x: -1, y: 0 }, targets, second, second).index).toBe(0);
  });

  it('goes down when the items of its only row have different heights', () => {
    const targets = gridOf([cell(0, 0, 100, 80), cell(110, 0, 100, 40)]);
    expect(sortPositionAt({ x: 100, y: 200 }, targets, from).index).toBe(2);
    expect(sortPositionAt({ x: 100, y: -50 }, targets, from).index).toBe(0);
  });

  it('tells rows without a gap apart', () => {
    const upwards = [cell(0, 0.1 + 0.2, 100, 40), cell(0, 0.3 - 40, 100, 40)];
    expect(sortPositionAt({ x: 50, y: -60 }, gridOf(upwards), from).index).toBe(2);
  });
});
