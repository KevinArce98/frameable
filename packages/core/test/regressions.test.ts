import { describe, expect, it } from 'vitest';
import {
  HANDLES,
  arrangeFrames,
  center,
  clampZoom,
  fitViewport,
  moveItem,
  nextSortPosition,
  resize,
  snapToFrames,
  snapToGrid,
  snapToSpacing,
  sortPositionAt,
  sortTargets,
  toStyle,
  toWarpedStyle,
  zoomAround,
} from '../src';
import { rotateVector } from '../src/geometry';
import type { Frame, SnapContext, Snapper, SortableList } from '../src';

const box = (x: number, y: number, width = 50, height = 50, rotation = 0): Frame => ({
  x,
  y,
  width,
  height,
  rotation,
});

const resizing = (handle: 'e' | 'w'): SnapContext => ({
  kind: 'resize',
  handle,
  threshold: 4,
  source: 'pointer',
});

describe('resizing a corner with a locked ratio', () => {
  it('does not jump when the pointer moves out on one axis and in on the other', () => {
    const frame = box(0, 0, 200, 100);
    for (const handle of ['nw', 'ne', 'se', 'sw'] as const) {
      let previous: number | null = null;
      for (let angle = 0; angle <= 360; angle += 0.25) {
        const delta = rotateVector({ x: 60, y: 0 }, angle);
        const { width, height } = resize(frame, { handle, delta, preserveAspect: true });
        expect(width / height).toBeCloseTo(2, 9);
        if (previous !== null) expect(Math.abs(width - previous)).toBeLessThan(2);
        previous = width;
      }
    }
  });

  it('follows the larger change when both axes agree', () => {
    const grown = resize(box(0, 0, 200, 100), {
      handle: 'se',
      delta: { x: 100, y: 10 },
      preserveAspect: true,
    });
    expect(grown).toMatchObject({ width: 300, height: 150 });
  });
});

describe('snapping never moves a resized edge against the pointer', () => {
  function widthsWhileGrowing(frame: Frame, handle: 'e' | 'w', snap: Snapper): number[] {
    const direction = handle === 'e' ? 1 : -1;
    return Array.from({ length: 240 }, (_, step) => {
      const delta = rotateVector({ x: direction * step * 0.5, y: 0 }, frame.rotation);
      const raw = resize(frame, { handle, delta });
      return snap(raw, { ...resizing(handle), initial: frame })?.frame.width ?? raw.width;
    });
  }

  const isGrowing = (widths: number[]) =>
    widths.every((width, index) => index === 0 || width >= (widths[index - 1] ?? 0) - 1e-6);

  it('with equal gaps', () => {
    const snap = snapToSpacing([box(-100, 0), box(400, 0)]);
    expect(isGrowing(widthsWhileGrowing(box(100, 0), 'e', snap))).toBe(true);
    expect(isGrowing(widthsWhileGrowing(box(200, 0), 'w', snap))).toBe(true);
  });

  it('draws two gap guides for every equal gap', () => {
    const snap = snapToSpacing([box(0, 0), box(300, 0)]);
    expect(snap(box(100, 0, 149), resizing('e'))).toMatchObject({
      frame: { width: 150 },
      guides: [{ kind: 'gap' }, { kind: 'gap' }],
    });
    expect(snap(box(100, 0, 76), resizing('e'))).toBeNull();
    expect(snapToSpacing([box(-70, 0), box(0, 0)])(box(55, 0, 12), resizing('e'))).toBeNull();
  });

  it('with a tilted frame between several targets', () => {
    const targets = Array.from({ length: 14 }, (_, index) =>
      box(((index * 137) % 700) - 100, ((index * 251) % 700) - 100, 20 + index * 3, 30 + index * 2)
    );
    const snap = snapToFrames(targets);
    for (const rotation of [-40, -6, 0, 12, 30, 57])
      for (const handle of ['e', 'w'] as const)
        expect(isGrowing(widthsWhileGrowing(box(200, 200, 96, 60, rotation), handle, snap))).toBe(
          true
        );
  });
});

describe('sorting', () => {
  type Item = { id: string; frame: Frame };
  const list = (
    id: string,
    frame: Frame,
    frames: Frame[],
    direction: SortableList<Item>['direction'] = 'vertical'
  ): SortableList<Item> => ({
    id,
    frame,
    direction,
    items: frames.map((item, index) => ({ id: `${id}${index}`, frame: item })),
  });
  const targetsOf = (lists: SortableList<Item>[]) => sortTargets(lists, item => item.frame);
  const cells = arrangeFrames(
    Array.from({ length: 4 }, () => ({ width: 140, height: 44 })),
    { columns: 2, gap: 12 }
  );
  const lastCell = cells[3] ?? box(0, 0);
  const grid = list('grid', box(0, 0, 292, 300), cells.slice(0, 3), 'grid');
  const other = list('other', box(-400, 0, 140, 300), [box(-400, 0, 140, 44)]);

  it('appends to a grid when the item is dropped on its empty cell', () => {
    const from = { list: 'other', index: 0 };
    const to = sortPositionAt(center(lastCell), targetsOf([other, grid]), from);
    expect(to).toEqual({ list: 'grid', index: 3 });
    expect(moveItem([other, grid], from, to)[1]?.items.map(({ id }) => id)).toEqual([
      'grid0',
      'grid1',
      'grid2',
      'other0',
    ]);
  });

  it('moves an item of the grid to its end from the empty cell', () => {
    const from = { list: 'grid', index: 0 };
    expect(sortPositionAt(center(lastCell), targetsOf([grid]), from)).toEqual({
      list: 'grid',
      index: 2,
    });
  });

  it('reads a row by its tallest item', () => {
    const uneven = list(
      'grid',
      box(0, 0, 210, 120),
      [box(0, 0, 100, 40), box(110, 0, 100, 120)],
      'grid'
    );
    const from = { list: 'other', index: 0 };
    const targets = targetsOf([other, uneven]);
    expect(sortPositionAt({ x: 20, y: 60 }, targets, from)).toEqual({ list: 'grid', index: 0 });
  });

  it('reaches and leaves the empty cell with the arrows', () => {
    const targets = targetsOf([other, grid]);
    const from = { list: 'other', index: 0 };
    const up = { x: 0, y: -1 };
    const down = { x: 0, y: 1 };
    const at = (index: number) => ({ list: 'grid', index });
    expect(nextSortPosition(down, targets, at(1), from)).toEqual(at(3));
    expect(nextSortPosition(up, targets, at(3), from)).toEqual(at(1));
  });

  it('stays in a column when no list is below or above it', () => {
    const short = list('short', box(0, 0, 100, 200), [box(0, 0, 100), box(0, 60, 100)]);
    const tall = list('tall', box(120, 0, 100, 600), [box(120, 0, 100), box(120, 60, 100)]);
    const targets = targetsOf([short, tall]);
    const bottom = { list: 'short', index: 1 };
    const top = { list: 'tall', index: 0 };
    expect(nextSortPosition({ x: 0, y: 1 }, targets, bottom, bottom)).toEqual(bottom);
    expect(nextSortPosition({ x: 0, y: -1 }, targets, top, top)).toEqual(top);
    expect(nextSortPosition({ x: 1, y: 0 }, targets, bottom, bottom)).toEqual({
      list: 'tall',
      index: 1,
    });
  });

  it('goes to the list under the lifted item', () => {
    const wide = list(
      'wide',
      box(0, 0, 640, 60),
      [box(0, 0, 100), box(110, 0, 100), box(520, 0, 100)],
      'horizontal'
    );
    const left = list('left', box(0, 80, 300, 200), [box(0, 80, 300)]);
    const right = list('right', box(340, 80, 300, 200), [box(340, 80, 300)]);
    const targets = targetsOf([wide, left, right]);
    const below = (index: number) =>
      nextSortPosition({ x: 0, y: 1 }, targets, { list: 'wide', index }, { list: 'wide', index })
        .list;
    expect(below(0)).toBe('left');
    expect(below(2)).toBe('right');
  });
});

describe('unusable numbers', () => {
  it.each([0, -8, NaN, Infinity])('a grid step of %s does not snap', step => {
    const frame = box(13, 7, 31, 42);
    const snap = snapToGrid(step);
    expect(snap(frame, { kind: 'move', threshold: 4 })?.frame).toEqual(frame);
    for (const handle of HANDLES)
      expect(snap(frame, { kind: 'resize', handle, threshold: 4 })?.frame).toEqual(frame);
  });

  it('can snap one axis of a grid', () => {
    const snap = snapToGrid({ x: 10, y: 0 });
    expect(snap(box(13, 7), { kind: 'move', threshold: 4 })?.frame).toMatchObject({ x: 10, y: 7 });
  });

  it('a zoom that is not a number falls back to one', () => {
    expect(clampZoom(NaN)).toBe(1);
    expect(clampZoom(NaN, { minZoom: 2 })).toBe(2);
    const viewport = { zoom: 2, pan: { x: 5, y: 6 } };
    expect(zoomAround(viewport, NaN, { x: 1, y: 1 })).toEqual(viewport);
    expect(zoomAround(viewport, 0, { x: 1, y: 1 })).toEqual(viewport);
  });

  it('recovers from a broken viewport', () => {
    const recovered = zoomAround({ zoom: 0, pan: { x: NaN, y: 0 } }, 2, { x: 10, y: 10 });
    expect(recovered).toEqual({ zoom: 2, pan: { x: -10, y: -10 } });
  });

  it('does not fit into a container without a size', () => {
    expect(fitViewport(box(0, 0), { width: 0, height: 100 })).toBeNull();
  });

  it('a warp that cannot be projected keeps the plain style', () => {
    const frame = box(0, 0, 100, 100);
    expect(toWarpedStyle(frame, { se: { x: -0.5, y: -0.5 } })).toEqual(toStyle(frame));
  });
});
