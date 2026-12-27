import { expect, it } from 'vitest';
import { containsPoint, hitTest, localToSurface } from '../src';
import type { Frame } from '../src';

const box: Frame = { x: 0, y: 0, width: 100, height: 20, rotation: 0 };

it('includes the edges and leaves out what is past them', () => {
  expect(containsPoint(box, { x: 100, y: 20 })).toBe(true);
  expect(containsPoint(box, { x: 100.1, y: 10 })).toBe(false);
});

it('follows the rotation and the skew instead of the bounding box', () => {
  const turned = { ...box, rotation: 90 };
  expect(containsPoint(turned, { x: 50, y: 55 })).toBe(true);
  expect(containsPoint(turned, { x: 5, y: 10 })).toBe(false);
  const skewed = { ...box, rotation: 30, skewX: 40 };
  expect(containsPoint(skewed, localToSurface(skewed, { x: 49, y: 9 }))).toBe(true);
  expect(containsPoint(skewed, localToSurface(skewed, { x: 51, y: 9 }))).toBe(false);
});

it('widens every side by the margin', () => {
  expect(containsPoint(box, { x: 104, y: 24 }, { margin: 4 })).toBe(true);
  expect(containsPoint(box, { x: 105, y: 10 }, { margin: 4 })).toBe(false);
});

it('lists the items under a point, the last one drawn first', () => {
  const items = [
    { id: 'back', frame: box },
    { id: 'far', frame: { ...box, x: 500 } },
    { id: 'front', frame: { ...box, x: 50 } },
  ];
  const idsAt = (x: number, margin?: number) =>
    hitTest(items, { x, y: 10 }, item => item.frame, margin === undefined ? {} : { margin }).map(
      ({ id }) => id
    );
  expect(idsAt(75)).toEqual(['front', 'back']);
  expect(idsAt(10)).toEqual(['back']);
  expect(idsAt(300)).toEqual([]);
  expect(idsAt(495, 5)).toEqual(['far']);
  expect(items.map(({ id }) => id)).toEqual(['back', 'far', 'front']);
});
