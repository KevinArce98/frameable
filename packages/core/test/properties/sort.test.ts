import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  arrangeFrames,
  center,
  moveItem,
  nextSortPosition,
  sortPositionAt,
  sortTargets,
} from '../../src';
import type { Frame, SortDirection } from '../../src';
import { sizes } from './arbitraries';
import { forAll } from './helpers';

type Size = Pick<Frame, 'width' | 'height'>;

const lengths = fc.array(sizes, { minLength: 1, maxLength: 7 });
const places = fc.nat(6);

function listOf(items: readonly Size[], direction: SortDirection, reversed = false) {
  const columns = { vertical: 1, horizontal: items.length, grid: 3 }[direction];
  const placed = arrangeFrames(items, { columns, gap: 8 });
  const frames = reversed ? placed.reverse() : placed;
  const targets = sortTargets([{ id: 'list', items: frames, direction, reversed }], item => item);
  return { frames, targets };
}

describe('any list', () => {
  it.each(['vertical', 'horizontal'] as const)('keeps an item in its place: %s', direction =>
    forAll(lengths, fc.boolean(), places, (items, reversed, picked) => {
      const { frames, targets } = listOf(items, direction, reversed);
      const place = { list: 'list', index: picked % items.length };
      expect(sortPositionAt(center(frames[place.index]!), targets, place)).toEqual(place);
    })
  );

  it('keeps an item in its place in a grid of equal cells', () =>
    forAll(sizes, fc.integer({ min: 1, max: 9 }), places, (cell, count, picked) => {
      const { frames, targets } = listOf(Array(count).fill(cell), 'grid');
      const place = { list: 'list', index: picked % count };
      expect(sortPositionAt(center(frames[place.index]!), targets, place)).toEqual(place);
    }));

  it.each([
    ['vertical', { x: 0, y: 1 }],
    ['horizontal', { x: 1, y: 0 }],
  ] as const)('never leaves it with the arrows, which undo each other: %s', (direction, arrow) =>
    forAll(lengths, fc.boolean(), places, places, (items, reversed, origin, picked) => {
      const { targets } = listOf(items, direction, reversed);
      const from = { list: 'list', index: origin % items.length };
      const current = { list: 'list', index: picked % items.length };
      const next = nextSortPosition(arrow, targets, current, from);
      expect(next.index).toBeGreaterThanOrEqual(0);
      expect(next.index).toBeLessThan(items.length);
      if (next.index === current.index) return;
      const back = { x: -arrow.x, y: -arrow.y };
      expect(nextSortPosition(back, targets, next, from)).toEqual(current);
    })
  );

  it('is the same after an item leaves and comes back', () =>
    forAll(
      fc.array(fc.nat(), { minLength: 1, maxLength: 6 }),
      fc.array(fc.nat(), { maxLength: 6 }),
      places,
      places,
      fc.boolean(),
      (own, others, origin, target, isAway) => {
        const lists = [
          { id: 'own', items: own },
          { id: 'others', items: others },
        ];
        const from = { list: 'own', index: origin % own.length };
        const to = isAway
          ? { list: 'others', index: target % (others.length + 1) }
          : { list: 'own', index: target % own.length };
        expect(moveItem(moveItem(lists, from, to), to, from)).toEqual(lists);
      }
    ));
});
