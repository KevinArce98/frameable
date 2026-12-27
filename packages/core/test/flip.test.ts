import { describe, expect, it } from 'vitest';
import {
  HANDLES,
  aabb,
  applyToGroup,
  corners,
  frameDelta,
  groupBounds,
  handlePosition,
  mirroredHandle,
  resize,
  toFlipTransform,
} from '../src';
import { framesEqual } from '../src/geometry';
import type { Frame, Handle, Point } from '../src';

const base: Frame = { x: 100, y: 100, width: 100, height: 50, rotation: 0 };

function contentPoint(frame: Frame, handle: Handle): Point {
  return handlePosition(frame, mirroredHandle(handle, base, frame));
}

describe('resize with flip', () => {
  it('stops at zero without it', () => {
    expect(resize(base, { handle: 'e', delta: { x: -150, y: 0 } })).toEqual({ ...base, width: 0 });
  });

  it('mirrors the frame past the opposite edge and back', () => {
    const across = resize(base, { handle: 'e', delta: { x: -150, y: 0 }, flip: true });
    expect(across).toEqual({ ...base, x: 50, width: 50, flipX: true });
    const back = resize(across, { handle: 'w', delta: { x: 150, y: 0 }, flip: true });
    expect(back).toEqual({ ...base, flipX: false });
    expect(framesEqual(back, base)).toBe(true);
  });

  it.each(HANDLES.flatMap(handle => [0, 30, 90, -135].map(rotation => ({ handle, rotation }))))(
    'keeps the opposite handle of $handle fixed at $rotation degrees',
    ({ handle, rotation }) => {
      const frame = { ...base, rotation };
      const opposite = HANDLES[(HANDLES.indexOf(handle) + 4) % 8]!;
      const anchor = handlePosition(frame, opposite);
      const grabbed = handlePosition(frame, handle);
      const delta = { x: 2.2 * (anchor.x - grabbed.x), y: 2.2 * (anchor.y - grabbed.y) };
      const next = resize(frame, { handle, delta, flip: true });
      expect(next.width).toBeGreaterThanOrEqual(0);
      expect(next.height).toBeGreaterThanOrEqual(0);
      const fixed = contentPoint(next, opposite);
      expect(fixed.x).toBeCloseTo(anchor.x, 9);
      expect(fixed.y).toBeCloseTo(anchor.y, 9);
      const dragged = contentPoint(next, handle);
      expect(dragged.x).toBeCloseTo(grabbed.x + delta.x, 9);
      expect(dragged.y).toBeCloseTo(grabbed.y + delta.y, 9);
    }
  );

  it('keeps the ratio, the center and the size limits', () => {
    const locked = resize(base, {
      handle: 'se',
      delta: { x: -300, y: -60 },
      preserveAspect: true,
      flip: true,
    });
    expect(locked).toMatchObject({ x: -100, y: 0, width: 200, height: 100 });
    expect(locked).toMatchObject({ flipX: true, flipY: true });
    const centered = resize(base, {
      handle: 'e',
      delta: { x: -80, y: 0 },
      fromCenter: true,
      flip: true,
    });
    expect(centered).toEqual({ ...base, x: 120, width: 60, flipX: true });
    const small = resize(base, { handle: 'e', delta: { x: -105, y: 0 }, minWidth: 40, flip: true });
    expect(small).toEqual({ ...base, x: 60, width: 40, flipX: true });
  });

  it('stops at the bounds, and does not flip when the other side has no room', () => {
    const bounds = { x: 30, y: 0, width: 400, height: 300, rotation: 0 };
    const options = { handle: 'e', delta: { x: -300, y: 0 }, flip: true, bounds } as const;
    expect(resize(base, options)).toEqual({ ...base, x: 30, width: 70, flipX: true });
    expect(resize(base, { ...options, minWidth: 80 })).toEqual({ ...base, width: 80 });
  });
});

describe('flipped frames', () => {
  it('differ from the original and report it in the delta', () => {
    const mirrored = { ...base, flipX: true };
    expect(framesEqual(base, mirrored)).toBe(false);
    expect(framesEqual({ ...base, flipX: false }, base)).toBe(true);
    expect(frameDelta(base, mirrored)).toEqual({ flipX: true });
    expect(frameDelta(mirrored, base)).toEqual({ flipX: false });
  });

  it('swap the handles across the mirrored axis', () => {
    expect(mirroredHandle('se', base, { ...base, flipX: true })).toBe('sw');
    expect(mirroredHandle('se', base, { ...base, flipX: true, flipY: true })).toBe('nw');
    expect(mirroredHandle('e', base, { ...base, flipY: true })).toBe('e');
  });

  it('have a transform for their content', () => {
    expect(toFlipTransform(base)).toBe('none');
    expect(toFlipTransform({ ...base, flipX: true })).toBe('scale(-1, 1)');
    expect(toFlipTransform({ ...base, flipX: true, flipY: true })).toBe('scale(-1, -1)');
  });
});

describe('applyToGroup across an edge', () => {
  it.each([
    { flipX: true, flipY: false },
    { flipX: false, flipY: true },
    { flipX: true, flipY: true },
  ])('mirrors every corner of the members with %j', ({ flipX, flipY }) => {
    const members: Frame[] = [
      { x: 0, y: 0, width: 80, height: 40, rotation: 25 },
      { x: 150, y: 60, width: 30, height: 90, rotation: -70, flipX: true },
    ];
    const from = groupBounds(members)!;
    const to = {
      ...from,
      ...(flipX ? { flipX } : {}),
      ...(flipY ? { flipY } : {}),
    };
    const middle = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    applyToGroup(members, from, to).forEach((moved, index) => {
      const member = members[index]!;
      const expected = corners(member).map(({ x, y }) => ({
        x: flipX ? 2 * middle.x - x : x,
        y: flipY ? 2 * middle.y - y : y,
      }));
      const inOrder = (points: Point[]) =>
        points.map(({ x, y }) => [x, y]).sort(([a = 0], [b = 0]) => a - b);
      const actual = inOrder(corners(moved));
      inOrder(expected).forEach(([x = NaN, y = NaN], corner) => {
        expect(actual[corner]?.[0]).toBeCloseTo(x);
        expect(actual[corner]?.[1]).toBeCloseTo(y);
      });
      expect(Boolean(moved.flipX)).toBe(Boolean(member.flipX) !== flipX);
      expect(Boolean(moved.flipY)).toBe(flipY);
    });
  });

  it('keeps the flips of the members in any other change', () => {
    const member = { ...base, flipY: true };
    const [moved] = applyToGroup([member], base, { ...base, x: 0 });
    expect(moved).toEqual({ ...member, x: 0 });
    expect(aabb(member)).toMatchObject({ x: 100, y: 100, width: 100, height: 50 });
  });
});

it('flips with a locked ratio without jumping', () => {
  const wide: Frame = { x: 0, y: 0, width: 400, height: 300, rotation: 0 };
  const cornerHandles = ['se', 'sw', 'ne', 'nw'] as const;
  const paths = cornerHandles.flatMap(handle => [-120, 60, 120, 700].map(y => ({ handle, y })));
  for (const { handle, y } of paths) {
    const widths = Array.from({ length: 2400 }, (_, step) => {
      const delta = { x: step - 1200, y };
      const next = resize(wide, { handle, delta, aspectRatio: 4 / 3, flip: true });
      expect(next.height).toBeCloseTo(next.width * 0.75);
      return next.width;
    });
    const jumps = widths.map((width, step) => Math.abs(width - (widths[step - 1] ?? width)));
    expect(Math.max(...jumps)).toBeLessThan(8);
  }
});
