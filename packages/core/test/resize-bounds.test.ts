import { describe, expect, it } from 'vitest';
import { HANDLES, aabb, localToSurface, resize } from '../src';
import { HANDLE_DIRECTION } from '../src/geometry';
import type { Frame, Handle, Point, ResizeOptions } from '../src';

const bounds: Frame = { x: 0, y: 0, width: 400, height: 300, rotation: 0 };
const base: Frame = { x: 100, y: 100, width: 100, height: 50, rotation: 0 };

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function overflow(frame: Frame, limits: Frame): [number, number, number, number] {
  const box = aabb(frame);
  return [
    limits.x - box.x,
    limits.y - box.y,
    box.x + box.width - (limits.x + limits.width),
    box.y + box.height - (limits.y + limits.height),
  ];
}

function anchorPoint(frame: Frame, handle: Handle, fromCenter: boolean, locked: boolean): Point {
  const [hx, hy] = HANDLE_DIRECTION[handle];
  if (fromCenter) return localToSurface(frame, { x: 0, y: 0 });
  const edgeOnly = !locked && (hx === 0 || hy === 0);
  const ax = edgeOnly && hx === 0 ? -1 : -hx;
  const ay = edgeOnly && hy === 0 ? -1 : -hy;
  return localToSurface(frame, { x: (ax * frame.width) / 2, y: (ay * frame.height) / 2 });
}

describe('resize with bounds on an unrotated frame', () => {
  it('stops the dragged edge and keeps the anchor edge', () => {
    const far = { x: 999, y: 999 };
    const back = { x: -999, y: -999 };
    expect(resize(base, { handle: 'e', delta: far, bounds })).toEqual({ ...base, width: 300 });
    expect(resize(base, { handle: 's', delta: far, bounds })).toEqual({ ...base, height: 200 });
    expect(resize(base, { handle: 'w', delta: back, bounds })).toEqual({
      ...base,
      x: 0,
      width: 200,
    });
    expect(resize(base, { handle: 'n', delta: back, bounds })).toEqual({
      ...base,
      y: 0,
      height: 150,
    });
  });

  it('keeps growing a corner on the free axis', () => {
    const next = resize(base, { handle: 'se', delta: { x: 999, y: 70 }, bounds });
    expect(next).toEqual({ ...base, width: 300, height: 120 });
  });

  it('stops both sides at the nearest edge from the center', () => {
    const next = resize(base, { handle: 'e', delta: { x: 999, y: 0 }, fromCenter: true, bounds });
    expect(next).toEqual({ ...base, x: 0, width: 300 });
  });

  it('changes nothing while the frame fits', () => {
    for (const handle of HANDLES) {
      const options = { handle, delta: { x: 13.7, y: -8.3 } };
      expect(resize(base, { ...options, bounds })).toEqual(resize(base, options));
    }
  });

  it('stops at the box around rotated bounds', () => {
    const upright = { ...bounds, rotation: 90 };
    const resized = resize(base, { handle: 's', delta: { x: 0, y: 999 }, bounds: upright });
    expect(resized.height).toBeCloseTo(250);
    expect(
      resize(base, { handle: 'e', delta: { x: 999, y: 0 }, bounds: upright }).width
    ).toBeCloseTo(250);
  });

  it('treats infinite bounds as no bounds', () => {
    const endless: Frame = { x: -Infinity, y: 0, width: Infinity, height: Infinity, rotation: 0 };
    const options = { handle: 'se', delta: { x: 999, y: 999 } } as const;
    expect(resize(base, { ...options, bounds: endless })).toEqual(resize(base, options));
  });
});

describe('resize with bounds and a locked ratio', () => {
  it('stops an edge handle when the perpendicular axis hits the bounds', () => {
    const low: Frame = { ...base, y: 200 };
    const next = resize(low, {
      handle: 'e',
      delta: { x: 999, y: 0 },
      preserveAspect: true,
      bounds,
    });
    expect(next.width).toBeCloseTo(300, 9);
    expect(next.height).toBeCloseTo(150, 9);
    expect(next.x).toBeCloseTo(100, 9);
    expect(next.y).toBeCloseTo(150, 9);
  });

  it('holds an explicit ratio that the initial frame does not have', () => {
    const next = resize(base, { handle: 's', delta: { x: 0, y: 999 }, aspectRatio: 1, bounds });
    expect(next.width).toBeCloseTo(200, 9);
    expect(next.height).toBeCloseTo(200, 9);
    expect(next.y).toBeCloseTo(100, 9);
  });
});

describe('resize with bounds on a rotated frame', () => {
  it('keeps growing along the axis that does not push past the bounds', () => {
    const start: Frame = { x: 250, y: 60, width: 100, height: 50, rotation: 90 };
    const next = resize(start, { handle: 'se', delta: { x: -100, y: 999 }, bounds });
    expect(aabb(next).x).toBeCloseTo(175, 9);
    expect(aabb(next).y + aabb(next).height).toBeCloseTo(300, 9);
  });

  it('moves without jumps when dragged along the bounds', () => {
    const start: Frame = { x: 100, y: 80, width: 120, height: 60, rotation: 30 };
    const box = aabb(start);
    const tight: Frame = { ...box, height: 300 };
    let previous = resize(start, { handle: 'se', delta: { x: -60, y: 20 }, bounds: tight });
    for (let step = 1; step <= 1200; step += 1) {
      const next = resize(start, {
        handle: 'se',
        delta: { x: -60 + step / 10, y: 20 },
        bounds: tight,
      });
      expect(Math.abs(next.width - previous.width)).toBeLessThan(0.5);
      expect(Math.abs(next.height - previous.height)).toBeLessThan(0.5);
      previous = next;
    }
  });
});

describe('resize with bounds that conflict with other limits', () => {
  it('lets the minimum size win', () => {
    const start: Frame = { x: 380, y: 100, width: 20, height: 20, rotation: 0 };
    const options = { handle: 'se', delta: { x: 50, y: 5 }, minWidth: 60, bounds } as const;
    expect(resize(start, options)).toMatchObject({ x: 380, width: 60, height: 25 });
    const locked = resize(start, { ...options, preserveAspect: true });
    expect(locked).toMatchObject({ width: 60, height: 60 });
  });

  it('respects the maximum size when the initial frame exceeds it', () => {
    const next = resize(base, { handle: 'se', delta: { x: 0, y: 999 }, maxWidth: 80, bounds });
    expect(next).toEqual({ ...base, width: 80, height: 200 });
  });
});

describe('resize with bounds when the initial frame sticks out', () => {
  const outside: Frame = { x: 350, y: 100, width: 100, height: 50, rotation: 0 };

  it('does not jump, shrink or go further out', () => {
    const still = resize(outside, { handle: 'e', delta: { x: 0, y: 0 }, bounds });
    expect(still).toEqual(outside);
    const further = resize(outside, { handle: 'se', delta: { x: 40, y: 30 }, bounds });
    expect(further).toEqual({ ...outside, height: 80 });
    const inward = resize(outside, { handle: 'e', delta: { x: -10, y: 0 }, bounds });
    expect(inward).toEqual({ ...outside, width: 90 });
    const west = resize(outside, { handle: 'w', delta: { x: -999, y: 0 }, bounds });
    expect(west).toEqual({ ...outside, x: 0, width: 450 });
  });
});

describe('resize with bounds holds its invariants for any drag', () => {
  const rotations = [0, 17, 45, 90, 133, 180, -60, -90];
  const flags = [false, true];

  for (const handle of HANDLES) {
    it(`handle ${handle}`, () => {
      const random = seededRandom(HANDLES.indexOf(handle) + 1);
      for (const rotation of rotations) {
        for (const ratio of ['free', 'preserve', 'explicit'] as const) {
          for (const fromCenter of flags) {
            for (let run = 0; run < 60; run += 1) {
              const start: Frame = {
                x: random() * 300,
                y: random() * 300,
                width: 5 + random() * 200,
                height: 5 + random() * 200,
                rotation,
              };
              const box = aabb(start);
              const slack = () => (random() < 0.25 ? 0 : random() * 150);
              const [left, top] = [slack(), slack()];
              const room: Frame = {
                x: box.x - left,
                y: box.y - top,
                width: box.width + left + slack(),
                height: box.height + top + slack(),
                rotation: 0,
              };
              const options: ResizeOptions = {
                handle,
                delta: { x: (random() - 0.5) * 1200, y: (random() - 0.5) * 1200 },
                fromCenter,
                ...(ratio === 'preserve' ? { preserveAspect: true } : {}),
                ...(ratio === 'explicit' ? { aspectRatio: 0.3 + random() * 3 } : {}),
              };
              const locked = ratio !== 'free';
              const label = JSON.stringify({ start, room, options });
              const next = resize(start, { ...options, bounds: room });
              const free = resize(start, options);
              const sides = overflow(next, room);

              expect(Object.values(next).every(Number.isFinite), label).toBe(true);
              expect(Math.max(...sides), label).toBeLessThanOrEqual(1e-9);

              const before = anchorPoint(start, handle, fromCenter, locked);
              const after = anchorPoint(next, handle, fromCenter, locked);
              expect(Math.hypot(after.x - before.x, after.y - before.y), label).toBeLessThan(1e-9);

              if (locked && next.height > 1e-6) {
                const wanted = options.aspectRatio ?? start.width / start.height;
                expect(Math.abs(next.width / next.height / wanted - 1), label).toBeLessThan(1e-9);
              }

              const reachedTarget =
                Math.abs(next.width - free.width) < 1e-6 &&
                Math.abs(next.height - free.height) < 1e-6;
              const touchesBounds = Math.max(...sides) > -1e-6;
              expect(reachedTarget || touchesBounds, label).toBe(true);
            }
          }
        }
      }
    });
  }

  it('never pushes an outside frame further out', () => {
    const random = seededRandom(99);
    for (let run = 0; run < 4000; run += 1) {
      const start: Frame = {
        x: random() * 600 - 100,
        y: random() * 500 - 100,
        width: 5 + random() * 200,
        height: 5 + random() * 200,
        rotation: rotations[run % rotations.length]!,
      };
      const options: ResizeOptions = {
        handle: HANDLES[Math.floor(random() * HANDLES.length)]!,
        delta: { x: (random() - 0.5) * 800, y: (random() - 0.5) * 800 },
        fromCenter: random() < 0.5,
        preserveAspect: random() < 0.5,
        bounds,
      };
      const allowed = overflow(start, bounds).map(side => Math.max(side, 0));
      overflow(resize(start, options), bounds).forEach((side, index) => {
        expect(side, JSON.stringify({ start, options })).toBeLessThanOrEqual(
          allowed[index]! + 1e-9
        );
      });
    }
  });
});

describe('resize of a rotated frame against its bounds', () => {
  const random = seededRandom(11);
  const between = (low: number, high: number) => low + random() * (high - low);
  const cases = Array.from({ length: 300 }, () => {
    const frame: Frame = {
      x: between(0, 300),
      y: between(0, 300),
      width: between(20, 200),
      height: between(20, 200),
      rotation: between(-180, 180),
      ...(random() < 0.3 ? { skewX: between(-40, 40), skewY: between(-20, 20) } : {}),
    };
    const box = aabb(frame);
    const [left, top] = [between(0, 60), between(0, 60)];
    const area = {
      ...box,
      x: box.x - left,
      y: box.y - top,
      width: box.width + left + between(0, 60),
      height: box.height + top + between(0, 60),
    };
    const handle = HANDLES[Math.floor(random() * HANDLES.length)] ?? 'se';
    const from = { x: between(-350, 350), y: between(-350, 350) };
    const to = { x: between(-350, 350), y: between(-350, 350) };
    return { frame, area, handle, from, to };
  });

  it('never jumps while the pointer moves little by little', () => {
    const steps = 400;
    for (const { frame, area, handle, from, to } of cases) {
      const stride = Math.hypot(to.x - from.x, to.y - from.y) / steps;
      let previous: Frame | null = null;
      for (let step = 0; step <= steps; step += 1) {
        const delta = {
          x: from.x + ((to.x - from.x) * step) / steps,
          y: from.y + ((to.y - from.y) * step) / steps,
        };
        const next = resize(frame, { handle, delta, bounds: area });
        const change = previous
          ? Math.hypot(next.width - previous.width, next.height - previous.height)
          : 0;
        if (change > stride * 6) expect({ change, stride, frame, area, handle, delta }).toBeNull();
        previous = next;
      }
    }
  });

  it('gives the same size anywhere on the canvas', () => {
    for (const { frame, area, handle, to } of cases) {
      const far = 5e6;
      const sizeAt = (offset: number) =>
        resize(
          { ...frame, x: frame.x + offset, y: frame.y + offset },
          { handle, delta: to, bounds: { ...area, x: area.x + offset, y: area.y + offset } }
        );
      expect(sizeAt(far).width).toBeCloseTo(sizeAt(0).width, 4);
      expect(sizeAt(far).height).toBeCloseTo(sizeAt(0).height, 4);
    }
  });
});
