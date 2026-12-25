import { describe, expect, it } from 'vitest';
import {
  aabb,
  alignFrames,
  applyToGroup,
  center,
  corners,
  frameDelta,
  groupBounds,
  groupScaleIsExact,
  handlePosition,
  localToSurface,
  marqueeFrame,
  pinch,
  resize,
  rotate,
  skew,
  snapToFrames,
  snapToGrid,
  surfaceToLocal,
  toSVGTransform,
  toStyle,
} from '../src';
import { frameContains, framesIntersect } from '../src/selection';
import { framesEqual } from '../src/geometry';
import { satisfiesConstraints } from '../src/constraints';
import type { Frame, Point, SkewHandle } from '../src';

const box: Frame = { x: 100, y: 100, width: 200, height: 100, rotation: 0 };
const slanted: Frame = { ...box, rotation: 25, skewX: 20, skewY: -12 };

function expectPoint(actual: Point | undefined, expected: Point | undefined) {
  expect(actual?.x).toBeCloseTo(expected?.x ?? NaN, 6);
  expect(actual?.y).toBeCloseTo(expected?.y ?? NaN, 6);
}

function expectCorners(frame: Frame | undefined, expected: readonly Point[]) {
  if (!frame) throw new Error('There is no frame');
  corners(frame).forEach((corner, index) => expectPoint(corner, expected[index]));
}

const matrixOf = (transform: string): DOMMatrixInit => {
  const list = [...transform.matchAll(/(\w+)\(([^)]+)\)/g)];
  let [a, b, c, d] = [1, 0, 0, 1];
  for (const [, name, values = ''] of list) {
    const [first = 0, second = 0] = values
      .split(',')
      .map(value => (parseFloat(value) * Math.PI) / 180);
    const [m, n, o, p] =
      name === 'rotate'
        ? [Math.cos(first), Math.sin(first), -Math.sin(first), Math.cos(first)]
        : [1, Math.tan(second), Math.tan(first), 1];
    [a, b, c, d] = [a * m + c * n, b * m + d * n, a * o + c * p, b * o + d * p];
  }
  return { a, b, c, d };
};

describe('a frame with skew', () => {
  it('treats absent and zero skew as the same frame', () => {
    const zero = { ...box, skewX: 0, skewY: 0 };
    expect(corners(zero)).toEqual(corners(box));
    expect(framesEqual(zero, box)).toBe(true);
    expect(frameDelta(box, zero)).toEqual({});
    expect(toStyle(zero)).toEqual(toStyle(box));
  });

  it('has the corners that CSS draws', () => {
    const { a = 0, b = 0, c = 0, d = 0 } = matrixOf(toStyle(slanted).transform);
    const middle = center(slanted);
    const drawn = [
      [-100, -50],
      [100, -50],
      [100, 50],
      [-100, 50],
    ].map(([x = 0, y = 0]) => ({ x: middle.x + a * x + c * y, y: middle.y + b * x + d * y }));
    expectCorners(slanted, drawn);
  });

  it('converts to local coordinates and back', () => {
    const point = { x: 173, y: 88 };
    expectPoint(localToSurface(slanted, surfaceToLocal(slanted, point)), point);
  });

  it('writes the same transform for SVG', () => {
    const [, turn = 0, cx = 0, cy = 0] =
      /rotate\((\S+) (\S+) (\S+)\)/.exec(toSVGTransform(slanted)) ?? [];
    expect([turn, cx, cy].map(Number)).toEqual([25, 200, 150]);
    const flat = { ...slanted, rotation: 0 };
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = (
      /^matrix\((.+)\)$/.exec(toSVGTransform(flat))?.[1] ?? ''
    )
      .split(' ')
      .map(Number);
    expectPoint({ x: a * 100 + c * 100 + e, y: b * 100 + d * 100 + f }, corners(flat)[0]);
  });

  it('measures its bounding box from the slanted corners', () => {
    const skewed = { ...box, skewX: 45 };
    expect(aabb(skewed)).toMatchObject({ y: 100, height: 100, rotation: 0 });
    expect(aabb(skewed).x).toBeCloseTo(50);
    expect(aabb(skewed).width).toBeCloseTo(300);
    expect(aabb(skewed)).not.toHaveProperty('skewX');
  });

  it('is tested by its real shape in a marquee', () => {
    const skewed = { ...box, skewX: 45 };
    const emptyCorner = marqueeFrame({ x: 330, y: 102 }, { x: 345, y: 115 });
    expect(framesIntersect(aabb(skewed), emptyCorner)).toBe(true);
    expect(framesIntersect(skewed, emptyCorner)).toBe(false);
    expect(frameContains(skewed, marqueeFrame({ x: 190, y: 140 }, { x: 210, y: 160 }))).toBe(true);
    expect(frameContains(skewed, emptyCorner)).toBe(false);
  });

  it('reports the change of skew', () => {
    expect(frameDelta(box, { ...box, skewX: 10 })).toEqual({ skewX: 10 });
    expect(framesEqual(box, { ...box, skewY: 10 })).toBe(false);
  });
});

describe('skew', () => {
  const opposite: Record<SkewHandle, readonly [number, number]> = {
    n: [2, 3],
    e: [0, 3],
    s: [0, 1],
    w: [1, 2],
  };

  it.each(['n', 'e', 's', 'w'] as const)('keeps the edge opposite to %s fixed', handle => {
    const next = skew(slanted, { handle, delta: { x: 14, y: 9 } });
    for (const index of opposite[handle])
      expectPoint(corners(next)[index], corners(slanted)[index]);
    expect(next).toMatchObject({ width: 200, height: 100, rotation: 25 });
  });

  it('keeps the edge under the pointer', () => {
    const next = skew(box, { handle: 's', delta: { x: 40, y: 7 } });
    expectPoint(handlePosition(next, 's'), { x: 240, y: 200 });
    expect(next.skewY).toBeUndefined();
    const side = skew(box, { handle: 'w', delta: { x: 7, y: -30 } });
    expectPoint(handlePosition(side, 'w'), { x: 100, y: 120 });
    expect(side.skewX).toBeUndefined();
  });

  it('follows the axes of a rotated frame', () => {
    const next = skew({ ...box, rotation: 90 }, { handle: 's', delta: { x: 0, y: 100 } });
    expect(next.skewX).toBeCloseTo(45);
  });

  it('can turn around the center', () => {
    const next = skew(box, { handle: 'n', delta: { x: 50, y: 0 }, fromCenter: true });
    expect(center(next)).toEqual(center(box));
    expect(next.skewX).toBeCloseTo(-45);
  });

  it('rounds to a step', () => {
    expect(skew(box, { handle: 's', delta: { x: 30, y: 0 }, step: 15 }).skewX).toBe(15);
  });

  it('never folds the frame flat', () => {
    expect(skew(box, { handle: 's', delta: { x: 1e6, y: 0 } }).skewX).toBeCloseTo(80);
    const both = skew({ ...box, skewY: 60 }, { handle: 's', delta: { x: 1e6, y: 0 } });
    const slope = (degrees = 0) => Math.tan((degrees * Math.PI) / 180);
    expect(slope(both.skewX) * slope(both.skewY)).toBeCloseTo(0.95);
    expect(
      skew({ ...box, skewY: 60 }, { handle: 's', delta: { x: 1e6, y: 0 }, step: 15 }).skewX
    ).toBe(15);
  });

  it('leaves a frame without size alone', () => {
    const flat = { ...box, height: 0 };
    expect(skew(flat, { handle: 's', delta: { x: 10, y: 0 } })).toBe(flat);
  });

  describe('within bounds', () => {
    const bounds: Frame = { x: 0, y: 0, width: 320, height: 400, rotation: 0 };

    it('stops the dragged edge at the bounds', () => {
      const next = skew(box, { handle: 's', delta: { x: 90, y: 0 }, bounds });
      expectPoint(corners(next)[2], { x: 320, y: 200 });
      expectPoint(corners(next)[0], { x: 100, y: 100 });
    });

    it('falls back to the last step that fits', () => {
      const delta = { x: 60, y: 0 };
      expect(skew(box, { handle: 's', delta, bounds, step: 10 }).skewX).toBe(10);
      expect(skew(box, { handle: 's', delta, bounds, step: 15 }).skewX).toBe(0);
    });

    it('lets a frame that starts outside come back', () => {
      const outside = { ...box, x: 200 };
      expect(skew(outside, { handle: 's', delta: { x: 20, y: 0 }, bounds }).skewX).toBeCloseTo(0);
      expect(skew(outside, { handle: 's', delta: { x: -20, y: 0 }, bounds }).skewX).toBeLessThan(
        -11
      );
    });
  });
});

describe('other operations on a skewed frame', () => {
  it('resizes with the opposite corner fixed and the dragged one under the pointer', () => {
    const delta = { x: 37, y: 21 };
    const next = resize(slanted, { handle: 'se', delta });
    expectPoint(corners(next)[0], corners(slanted)[0]);
    const grabbed = corners(slanted)[2];
    expectPoint(corners(next)[2], { x: grabbed.x + delta.x, y: grabbed.y + delta.y });
    expect(next).toMatchObject({ rotation: 25, skewX: 20, skewY: -12 });
  });

  it('stops a resize at the bounds', () => {
    const bounds = { ...aabb(slanted), width: aabb(slanted).width + 15 };
    const next = resize(slanted, { handle: 'se', delta: { x: 200, y: 0 }, bounds });
    expect(satisfiesConstraints(next, { bounds })).toBe(true);
    expect(aabb(next).x + aabb(next).width).toBeCloseTo(bounds.x + bounds.width);
  });

  it('stops a rotation at the closest angle that fits', () => {
    const skewed = { ...box, skewX: 30 };
    const { width, height } = aabb(skewed);
    const bounds = { x: 0, y: 0, width: width + 4, height: height + 60, rotation: 0 };
    const next = rotate(skewed, { to: 80, bounds });
    expect(satisfiesConstraints(next, { bounds })).toBe(true);
    expect(next.rotation).toBeGreaterThan(10);
    expect(satisfiesConstraints(rotate(skewed, { to: next.rotation + 0.5 }), { bounds })).toBe(
      false
    );
  });

  it('keeps the skew in a pinch', () => {
    const next = pinch(
      slanted,
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ]
    );
    expect(next).toMatchObject({ width: 400, height: 200, skewX: 20, skewY: -12 });
  });
});

describe('snapping and aligning a skewed frame', () => {
  const skewed: Frame = { ...box, skewX: 45 };
  const wall: Frame = { x: 400, y: 0, width: 10, height: 10, rotation: 0 };

  it('aligns the bounding box when moving', () => {
    const result = snapToFrames([wall])({ ...skewed, x: 147 }, { kind: 'move', threshold: 5 });
    expect(aabb(result?.frame ?? box).x + 300).toBeCloseTo(400);
  });

  it('aligns the moving side of the bounding box when resizing', () => {
    const wide = { ...skewed, width: 246 };
    const result = snapToFrames([wall])(wide, { kind: 'resize', handle: 'e', threshold: 5 });
    const snapped = aabb(result?.frame ?? box);
    expect(snapped.x + snapped.width).toBeCloseTo(400);
    expectPoint(corners(result?.frame ?? box)[0], corners(wide)[0]);
    expect(result?.guides).toMatchObject([{ axis: 'x', position: 400 }]);
  });

  it('rounds its own width on a grid and keeps the opposite edge fixed', () => {
    const result = snapToGrid(50)(
      { ...skewed, width: 212 },
      { kind: 'resize', handle: 'e', threshold: 4 }
    );
    expect(result?.frame.width).toBe(200);
    expectPoint(corners(result?.frame ?? box)[0], corners({ ...skewed, width: 212 })[0]);
  });

  it('does not snap the skew itself', () => {
    const context = { kind: 'skew', handle: 's', threshold: 50 } as const;
    expect(snapToFrames([wall])(skewed, context)).toBeNull();
    expect(snapToGrid(50)(skewed, context)).toBeNull();
  });

  it('lines up bounding boxes', () => {
    const [aligned = box] = alignFrames([skewed, wall], 'left', wall);
    expect(aabb(aligned).x).toBeCloseTo(400);
  });
});

describe('groups with skewed members', () => {
  const plain: Frame = { x: 400, y: 260, width: 80, height: 60, rotation: 0 };
  const members = [slanted, plain];
  const group = groupBounds(members);
  if (!group) throw new Error('The group has members');

  const mapped = (point: Point, to: Frame): Point => {
    const local = surfaceToLocal(group, point);
    return localToSurface(to, {
      x: (local.x * to.width) / group.width,
      y: (local.y * to.height) / group.height,
    });
  };

  it.each([
    ['moved', { ...group, x: 7, y: -30 }],
    ['rotated', { ...group, rotation: 130 }],
    ['stretched', { ...group, width: group.width * 1.7, height: group.height * 0.6 }],
    ['squeezed', { ...group, width: group.width * 0.05 }],
    ['skewed', { ...group, skewX: 30, skewY: -10 }],
    ['everything', { ...group, width: 90, rotation: -40, skewY: 25 }],
  ])('places a skewed member exactly when the group is %s', (_, to) => {
    const [next] = applyToGroup(members, group, to);
    expectCorners(
      next,
      corners(slanted).map(corner => mapped(corner, to))
    );
  });

  it('keeps the rotation of a member when only its skew has to change', () => {
    const [next] = applyToGroup(members, group, { ...group, width: group.width * 1.5 });
    expect(next?.rotation).toBeCloseTo(25);
  });

  it('skews members that had no skew', () => {
    const to = { ...group, skewX: 30 };
    const [, next] = applyToGroup(members, group, to);
    expectCorners(
      next,
      corners(plain).map(corner => mapped(corner, to))
    );
    expect(next?.skewX).toBeCloseTo(30);
  });

  it('gives members without skew the same five fields as before', () => {
    const [, next = box] = applyToGroup(members, group, { ...group, rotation: 30 });
    expect(Object.keys(next)).toEqual(['x', 'y', 'width', 'height', 'rotation']);
  });

  it('keeps the size of a member without width', () => {
    const line = { ...slanted, width: 0 };
    const [next] = applyToGroup([line], group, {
      ...group,
      width: group.width * 2,
      height: group.height * 2,
    });
    expect(next?.width).toBe(0);
    expect(next?.height).toBeCloseTo(200);
  });

  it('survives a group squeezed to nothing', () => {
    const [next = box] = applyToGroup(members, group, { ...group, width: 0 });
    expect(Object.values(next).every(Number.isFinite)).toBe(true);
    expect(next.width).toBe(0);
  });

  it('does not lock the ratio because of a skewed member', () => {
    expect(groupScaleIsExact([slanted], group)).toBe(true);
    expect(groupScaleIsExact([{ ...plain, rotation: 25 }], group)).toBe(false);
  });
});
