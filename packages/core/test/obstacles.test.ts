import { describe, expect, it } from 'vitest';
import {
  HANDLES,
  aabb,
  avoidFrames,
  center,
  constrain,
  handlePosition,
  localToSurface,
  pinch,
  resize,
  rotate,
  skew,
} from '../src';
import { framesEqual } from '../src/geometry';
import { overlapsAny } from '../src/obstacles';
import type { Frame } from '../src';

const wall: Frame = { x: 200, y: 100, width: 100, height: 100, rotation: 0 };
const box = (x: number, y: number, width = 40, height = 20, rotation = 0): Frame => ({
  x,
  y,
  width,
  height,
  rotation,
});

function seededRandom(seed: number): (low: number, high: number) => number {
  let state = seed;
  return (low, high) => {
    state = (state * 48271) % 2147483647;
    return low + ((high - low) * state) / 2147483647;
  };
}

describe('avoidFrames', () => {
  it('keeps a frame that overlaps nothing, also when it touches', () => {
    for (const frame of [box(0, 0), box(160, 120), box(300, 120), box(220, 80), box(160, 80)])
      expect(avoidFrames(frame, [wall])).toBe(frame);
  });

  it.each([
    ['left', box(170, 140), box(160, 140)],
    ['right', box(280, 140), box(300, 140)],
    ['top', box(230, 85), box(230, 80)],
    ['bottom', box(230, 190), box(230, 200)],
    ['far side once it is past the middle', box(235, 150), box(235, 200)],
  ])('moves to the closest side: %s', (_, frame, expected) => {
    expect(avoidFrames(frame, [wall])).toEqual(expected);
  });

  it('skips a gap that is too narrow and uses one that fits exactly', () => {
    const narrow = { ...wall, x: 330 };
    expect(avoidFrames(box(290, 130), [wall, narrow])).toEqual(box(290, 80));
    const exact = { ...wall, x: 340 };
    expect(avoidFrames(box(290, 130), [wall, exact])).toEqual(box(300, 130));
  });

  it('stays inside the bounds and says when there is no place left', () => {
    const bounds = box(150, 100, 200, 100);
    expect(avoidFrames(box(240, 90), [wall], { bounds })).toEqual(box(300, 100));
    expect(avoidFrames(box(230, 90), [wall], { bounds: { ...bounds, x: 170 } })).toEqual(
      box(300, 100)
    );
    expect(avoidFrames(box(230, 90), [wall], { bounds: wall })).toBeNull();
  });

  it('moves along one axis only when it is locked', () => {
    expect(avoidFrames(box(230, 85), [wall], { axis: 'x' })).toEqual(box(160, 85));
    expect(avoidFrames(box(170, 150), [wall], { axis: 'y' })).toEqual(box(170, 200));
  });

  it('counts turned frames as the box around them and keeps their other fields', () => {
    const turned = { ...box(150, 140), rotation: 90, flipX: true };
    const moved = avoidFrames(turned, [wall]);
    expect(moved).toEqual({ ...turned, x: 150 });
    const diamond = { ...box(130, 130), rotation: 45 };
    const clear = avoidFrames({ ...diamond, x: 175 }, [wall]) ?? diamond;
    expect(aabb(clear).x + aabb(clear).width).toBeCloseTo(200);
    expect(clear.rotation).toBe(45);
  });

  it('finds a place that is free and as close as any other', () => {
    const random = seededRandom(7);
    let moves = 0;
    for (let round = 0; round < 300; round += 1) {
      const obstacles = Array.from({ length: 1 + (round % 8) }, () =>
        box(
          random(0, 260),
          random(0, 260),
          random(5, 90),
          random(5, 90),
          random(0, 1) > 0.7 ? 30 : 0
        )
      );
      const bounds = round % 3 === 0 ? box(-20, -20, 340, 340) : undefined;
      const options = bounds ? { bounds } : {};
      const frame = box(random(20, 240), random(20, 240), random(5, 70), random(5, 70));
      const isFree = (candidate: Frame) => {
        const { x, y, width, height } = candidate;
        const fits =
          !bounds ||
          (x >= -20.001 && y >= -20.001 && x + width <= 320.001 && y + height <= 320.001);
        return fits && !overlapsAny(candidate, obstacles);
      };
      const result = avoidFrames(frame, obstacles, options);
      const distance = result ? Math.hypot(result.x - frame.x, result.y - frame.y) : Infinity;
      if (result) expect(isFree(result)).toBe(true);
      if (distance === 0) continue;
      moves += 1;
      for (let sample = 0; sample < 60; sample += 1) {
        const reach = Math.min(distance, 200);
        const angle = random(0, 2 * Math.PI);
        const radius = random(0, reach) * 0.999;
        const other = {
          ...frame,
          x: frame.x + radius * Math.cos(angle),
          y: frame.y + radius * Math.sin(angle),
        };
        expect(isFree(other)).toBe(false);
      }
    }
    expect(moves).toBeGreaterThan(100);
  });
});

describe('resizing next to obstacles', () => {
  const base = box(100, 120, 60, 40);
  const obstacles = [wall];
  const far = { x: 999, y: 999 };

  it('stops the dragged edge and goes on along the free axis', () => {
    expect(resize(base, { handle: 'e', delta: far, obstacles })).toEqual({ ...base, width: 100 });
    const corner = resize(base, { handle: 'se', delta: { x: 90, y: 200 }, obstacles });
    expect(corner).toEqual({ ...base, width: 100, height: 240 });
  });

  it('passes over or under an obstacle, whichever is closer to the pointer', () => {
    const above = box(100, 20, 60, 40);
    const wide = resize(above, { handle: 'se', delta: { x: 200, y: 45 }, obstacles });
    expect(wide).toEqual({ ...above, width: 260, height: 80 });
    const tall = resize(above, { handle: 'se', delta: { x: 45, y: 200 }, obstacles });
    expect(tall).toEqual({ ...above, width: 100, height: 240 });
  });

  it('respects several obstacles and the bounds at once', () => {
    const floor = box(0, 260, 600, 10);
    const bounds = box(0, 0, 600, 600);
    const options = { handle: 'se', delta: { x: 90, y: 400 }, bounds } as const;
    expect(resize(base, { ...options, obstacles: [wall, floor] })).toEqual({
      ...base,
      width: 100,
      height: 140,
    });
    expect(resize(base, options).height).toBe(440);
  });

  it('keeps a locked ratio, the center and the size limits', () => {
    const locked = resize(base, { handle: 'e', delta: far, preserveAspect: true, obstacles });
    expect(locked.width).toBeCloseTo(100);
    expect(locked.width / locked.height).toBeCloseTo(1.5);
    const centered = resize(base, { handle: 'e', delta: far, fromCenter: true, obstacles });
    expect(centered.width).toBeCloseTo(140);
    expect(center(centered).x).toBeCloseTo(center(base).x);
    const small = { handle: 'e', delta: { x: 60, y: 0 }, maxWidth: 80, obstacles } as const;
    expect(resize(base, small).width).toBe(80);
  });

  it('stops a flipped frame at what is behind it', () => {
    const behind = box(20, 100, 30, 100);
    const options = { handle: 'e', flip: true, delta: { x: -999, y: 0 } } as const;
    expect(resize(base, { ...options, obstacles: [behind] })).toEqual({
      ...base,
      x: 50,
      width: 50,
      flipX: true,
    });
  });

  it('ignores what the frame already overlapped', () => {
    const over = box(180, 120, 60, 40);
    const next = resize(over, { handle: 'e', delta: { x: 30, y: 0 }, obstacles });
    expect(next).toEqual({ ...over, width: 90 });
  });

  it('never overlaps and changes nothing while the way is clear', () => {
    const random = seededRandom(11);
    let stops = 0;
    for (let round = 0; round < 600; round += 1) {
      const frame = box(
        random(100, 200),
        random(100, 200),
        random(10, 60),
        random(10, 60),
        random(0, 1) > 0.5 ? random(-180, 180) : 0
      );
      const around = Array.from({ length: 1 + (round % 5) }, () =>
        box(random(0, 350), random(0, 350), random(5, 80), random(5, 80))
      ).filter(obstacle => !overlapsAny(frame, [obstacle]));
      const handle = HANDLES[round % 8] ?? 'se';
      const options = {
        handle,
        delta: { x: random(-200, 200), y: random(-200, 200) },
        fromCenter: round % 7 === 0,
        preserveAspect: round % 5 === 0,
        flip: round % 4 === 0,
      };
      const free = resize(frame, options);
      const next = resize(frame, { ...options, obstacles: around });
      expect(overlapsAny(next, around)).toBe(false);
      if (!overlapsAny(free, around)) expect(next).toEqual(free);
      else stops += 1;
    }
    expect(stops).toBeGreaterThan(100);
  });
});

describe('other changes next to obstacles', () => {
  const obstacles = [wall];

  it('pushes a frame that turns away from an obstacle, around its center otherwise', () => {
    const bar = box(100, 140, 90, 20);
    const turned = rotate(bar, { to: 20, obstacles });
    expect(turned.rotation).toBe(20);
    expect(overlapsAny(turned, obstacles)).toBe(false);
    expect(aabb(turned).x + aabb(turned).width).toBeLessThanOrEqual(200 + 1e-6);
    const upright = box(150, 100, 20, 90);
    const flat = rotate(upright, { to: 90, obstacles });
    expect(aabb(flat).x + aabb(flat).width).toBeCloseTo(200);
    expect(flat.rotation).toBe(90);
  });

  it('stops a turn that has no room', () => {
    const upright = box(210, 0, 20, 90);
    const corridor = [box(190, -50, 10, 200), box(250, -50, 10, 200)];
    const turned = rotate(upright, { to: 90, obstacles: corridor });
    expect(turned.rotation).toBeGreaterThan(5);
    expect(turned.rotation).toBeLessThan(60);
    expect(overlapsAny(turned, corridor)).toBe(false);
  });

  it('stops a slant', () => {
    const frame = box(100, 120, 80, 40);
    const slanted = skew(frame, { handle: 'n', delta: { x: 90, y: 0 }, obstacles });
    expect(handlePosition(slanted, 'ne').x).toBeCloseTo(200);
    expect(handlePosition(slanted, 'sw')).toEqual(handlePosition(frame, 'sw'));
  });

  const spread = (middle: { x: number; y: number }, distance: number) =>
    [
      { x: middle.x - distance / 2, y: middle.y },
      { x: middle.x + distance / 2, y: middle.y },
    ] as const;

  it('stops a pinch that has no more room, without a jump', () => {
    const card = box(240, 240, 100, 100);
    const grid = [0, 1, 2, 3, 4].flatMap(column =>
      [0, 1, 2, 3, 4].map(row => box(column * 120, row * 120, 100, 100))
    );
    const others = grid.filter(({ x, y }) => x !== card.x || y !== card.y);
    const from = spread(center(card), 80);
    let previous = card;
    for (let distance = 80; distance <= 400; distance += 2) {
      const next = pinch(card, from, spread(center(card), distance), { obstacles: others });
      expect(overlapsAny(next, others)).toBe(false);
      expect(Math.abs(next.x - previous.x)).toBeLessThanOrEqual(2);
      expect(Math.abs(next.y - previous.y)).toBeLessThanOrEqual(2);
      previous = next;
    }
    expect(previous).toMatchObject({ x: 220, y: 220, width: 140, height: 140 });
  });

  it('lets a pinch carry the frame to the other side of an obstacle', () => {
    const frame = box(100, 120, 60, 60);
    const from = spread(center(frame), 40);
    const pushed = pinch(frame, from, spread(center(frame), 100), { obstacles });
    expect(pushed).toMatchObject({ x: 50, width: 150 });
    const across = pinch(frame, from, spread({ x: 330, y: 150 }, 80), { obstacles });
    expect(across).toMatchObject({ x: 300, width: 120 });
    const small = pinch(frame, from, spread({ x: 195, y: 150 }, 20), { obstacles });
    expect(small).toMatchObject({ x: 170, width: 30 });
  });

  it('grows inside a pocket and keeps a frame that has no other place', () => {
    const frame = box(100, 120, 60, 60);
    const bounds = box(90, 90, 100, 120);
    const crowded = [box(90, 90, 100, 25), box(165, 90, 30, 120)];
    const limits = { obstacles: crowded, bounds };
    const grown = pinch(frame, spread(center(frame), 40), spread(center(frame), 80), limits);
    expect(grown).toMatchObject({ x: 90, width: 75, height: 75 });
    expect(constrain(frame, { width: 300 }, limits)).toMatchObject({ x: 90, y: 120, width: 75 });
  });

  it('applies to changes from code', () => {
    const frame = box(100, 140);
    expect(constrain(frame, { x: 190 }, { obstacles })).toEqual(box(160, 140));
    expect(constrain(frame, { x: 290 }, { obstacles })).toEqual(box(300, 140));
    expect(constrain(frame, { width: 120 }, { obstacles })).toEqual(box(80, 140, 120));
    expect(constrain(frame, { x: 290, width: 300 }, { obstacles })).toEqual(box(300, 140, 300));
    expect(constrain(frame, { x: 190, width: 20 }, { obstacles })).toEqual(box(180, 140, 20));
    expect(constrain(frame, { x: 190 }, { obstacles, axis: 'y' })).toEqual(frame);
    const gap = [wall, { ...wall, x: 330 }];
    expect(constrain(frame, { x: 290, width: 20 }, { obstacles: gap })).toEqual(box(300, 140, 20));
    const over = box(190, 140);
    expect(constrain(over, { height: 30 }, { obstacles })).toEqual({ ...over, height: 30 });
  });

  it('keeps corners of a turned frame out of the way', () => {
    const turned = { ...box(120, 140, 60, 20), rotation: 30 };
    const next = resize(turned, { handle: 'e', delta: { x: 300, y: 170 }, obstacles });
    const corner = localToSurface(next, { x: next.width / 2, y: -next.height / 2 });
    expect(corner.x).toBeCloseTo(200);
    expect(framesEqual({ ...next, width: turned.width }, turned, 60)).toBe(true);
  });
});
