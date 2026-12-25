import { describe, expect, it } from 'vitest';
import {
  applyToGroup,
  groupBounds,
  handlePosition,
  localToSurface,
  resize,
  snapToSpacing,
  surfaceToLocal,
} from '../src';
import { HANDLE_DIRECTION } from '../src/geometry';
import type { Frame, Handle, Point } from '../src';

const slanted: Frame = {
  x: 100,
  y: 100,
  width: 200,
  height: 100,
  rotation: 25,
  skewX: 20,
  skewY: -12,
};

const members: Frame[] = [
  { x: 0, y: 0, width: 80, height: 40, rotation: 25, skewX: 30 },
  { x: 150, y: 60, width: 30, height: 90, rotation: -70, skewX: -15, skewY: 10, flipX: true },
  { x: 40, y: 120, width: 60, height: 60, rotation: 10 },
];

function contentCorners(frame: Frame): Point[] {
  return (['nw', 'ne', 'se', 'sw'] as const).map(corner => {
    const [hx, hy] = HANDLE_DIRECTION[corner];
    return localToSurface(frame, {
      x: (hx * frame.width * (frame.flipX ? -1 : 1)) / 2,
      y: (hy * frame.height * (frame.flipY ? -1 : 1)) / 2,
    });
  });
}

function expectPoint(actual: Point | undefined, expected: Point) {
  expect(actual?.x).toBeCloseTo(expected.x, 6);
  expect(actual?.y).toBeCloseTo(expected.y, 6);
}

describe('a resize of a skewed frame past the opposite edge', () => {
  it.each<{ handle: Handle; opposite: Handle; delta: Point; flips: Partial<Frame> }>([
    { handle: 'e', opposite: 'w', delta: { x: -260, y: 0 }, flips: { flipX: true } },
    { handle: 'n', opposite: 's', delta: { x: 0, y: 140 }, flips: { flipY: true } },
    {
      handle: 'se',
      opposite: 'nw',
      delta: { x: -260, y: -140 },
      flips: { flipX: true, flipY: true },
    },
  ])('keeps the skew and the anchor of $handle', ({ handle, opposite, delta, flips }) => {
    const origin = localToSurface(slanted, { x: 0, y: 0 });
    const target = localToSurface(slanted, delta);
    const result = resize(slanted, {
      handle,
      delta: { x: target.x - origin.x, y: target.y - origin.y },
      flip: true,
    });
    expect(result).toMatchObject({ rotation: 25, skewX: 20, skewY: -12, ...flips });
    expect(result.width).toBeCloseTo(flips.flipX ? 60 : 200, 6);
    expect(result.height).toBeCloseTo(flips.flipY ? 40 : 100, 6);
    expectPoint(handlePosition(result, handle), handlePosition(slanted, opposite));
  });
});

describe('a group with skewed frames across an edge', () => {
  const plain = groupBounds(members)!;

  it.each([
    { name: 'a plain group', from: plain },
    { name: 'a rotated and skewed group', from: { ...plain, rotation: 20, skewX: 25 } },
  ])('mirrors the content of every member of $name', ({ from }) => {
    for (const { flipX, flipY } of [
      { flipX: true, flipY: false },
      { flipX: false, flipY: true },
      { flipX: true, flipY: true },
    ]) {
      const to = {
        ...from,
        x: from.x - 30,
        width: from.width * 1.5,
        height: from.height * 0.6,
        flipX,
        flipY,
      };
      const follow = (point: Point) => {
        const { x, y } = surfaceToLocal(from, point);
        return localToSurface(to, { x: x * (flipX ? -1.5 : 1.5), y: y * (flipY ? -0.6 : 0.6) });
      };
      applyToGroup([members[0]!, members[1]!], from, to).forEach((moved, index) => {
        const member = members[index]!;
        const actual = contentCorners(moved);
        contentCorners(member).forEach((corner, at) => expectPoint(actual[at], follow(corner)));
        expect(Boolean(moved.flipX)).toBe(Boolean(member.flipX) !== flipX);
        expect(Boolean(moved.flipY)).toBe(flipY);
      });
    }
  });

  it('mirrors a plain member of a skewed group', () => {
    const from = { ...plain, skewX: 25 };
    const [moved] = applyToGroup([members[2]!], from, { ...from, flipX: true });
    const actual = contentCorners(moved!);
    contentCorners(members[2]!).forEach((corner, at) => {
      const { x, y } = surfaceToLocal(from, corner);
      expectPoint(actual[at], localToSurface(from, { x: -x, y }));
    });
  });
});

describe('equal gaps while resizing a skewed frame', () => {
  it('does not use the gap on the other side, because that side moves too', () => {
    const candidate: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 0, skewX: -45 };
    const before: Frame = { x: -170, y: 0, width: 100, height: 100, rotation: 0 };
    const after: Frame = { x: 173, y: 0, width: 100, height: 100, rotation: 0 };
    const context = { kind: 'resize', handle: 'se', threshold: 5, aspectRatio: 1 } as const;
    expect(snapToSpacing([before, after])(candidate, context)).toBeNull();
  });
});
