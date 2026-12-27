import { describe, expect, it } from 'vitest';
import { corners, localToSurface, toChildSpace, toParentSpace } from '../src';
import { framesEqual } from '../src/geometry';
import type { Frame, Point } from '../src';

const parent: Frame = { x: 100, y: 50, width: 200, height: 100, rotation: 0 };
const child: Frame = { x: 10, y: 20, width: 40, height: 30, rotation: 0 };

const insideParent = (outer: Frame, { x, y }: Point) =>
  localToSurface(outer, { x: x - outer.width / 2, y: y - outer.height / 2 });

function expectCorners(frame: Frame, points: readonly Point[]) {
  corners(frame).forEach(({ x, y }, index) => {
    expect(points[index]?.x).toBeCloseTo(x, 6);
    expect(points[index]?.y).toBeCloseTo(y, 6);
  });
}

describe('parent and child space', () => {
  it('starts at the top left corner of the parent', () => {
    expect(toParentSpace(child, parent)).toEqual({ ...child, x: 110, y: 70 });
    expect(toChildSpace({ ...child, x: 110, y: 70 }, parent)).toEqual(child);
  });

  it('turns with the parent', () => {
    const outer = toParentSpace(child, { ...parent, rotation: 90 });
    expect(outer.rotation).toBe(90);
    const [topLeft] = corners(outer);
    expect(topLeft.x).toBeCloseTo(230);
    expect(topLeft.y).toBeCloseTo(10);
  });

  it('keeps the size, the angle and the other fields exact', () => {
    const turned = { ...parent, rotation: 17.3 };
    const inner = { ...child, width: 33.3, rotation: 12.6, skewX: 10, flipX: true };
    const outer = toParentSpace(inner, turned);
    expect(outer).toMatchObject({
      width: 33.3,
      height: 30,
      rotation: 29.9,
      skewX: 10,
      flipX: true,
    });
    expect(toChildSpace({ ...outer, rotation: 17.3 }, turned).rotation).toBe(0);
  });

  it('mirrors the children of a mirrored parent', () => {
    const outer = toParentSpace({ ...child, rotation: 30 }, { ...parent, flipX: true });
    expect(outer.x + outer.width / 2).toBeCloseTo(100 + 200 - 30);
    expect(outer.rotation).toBeCloseTo(-30);
    expect(outer.flipX).toBe(true);
  });

  it('puts every corner where the browser draws it, and comes back', () => {
    const angles = [-140, -30, 0, 45, 90];
    for (const rotation of angles)
      for (const turn of angles)
        for (const skewX of [0, 20]) {
          const outer = { ...parent, rotation, skewX };
          const inner = { ...child, rotation: turn };
          const placed = toParentSpace(inner, outer);
          expectCorners(
            placed,
            corners(inner).map(corner => insideParent(outer, corner))
          );
          const back = toChildSpace(placed, outer);
          expectCorners(back, corners(inner));
          if (skewX === 0) expect(framesEqual(back, inner, 1e-6)).toBe(true);
        }
  });
});
