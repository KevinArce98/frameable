import { describe, expect, it } from 'vitest';
import { aabb, alignFrames, distributeFrames } from '../src';
import type { Alignment, Frame } from '../src';

const box = (x: number, y: number, width: number, height: number, rotation = 0): Frame => ({
  x,
  y,
  width,
  height,
  rotation,
});

const alignments: Alignment[] = ['left', 'center', 'right', 'top', 'middle', 'bottom'];

const anchorOf: Record<Alignment, (frame: Frame) => number> = {
  left: frame => frame.x,
  center: frame => frame.x + frame.width / 2,
  right: frame => frame.x + frame.width,
  top: frame => frame.y,
  middle: frame => frame.y + frame.height / 2,
  bottom: frame => frame.y + frame.height,
};

function gapsAlong(axis: 'x' | 'y', frames: Frame[]): number[] {
  const size = axis === 'x' ? 'width' : 'height';
  const boxes = frames.map(aabb).sort((a, b) => a[axis] - b[axis]);
  return boxes.slice(1).map((next, index) => {
    const previous = boxes[index] ?? next;
    return next[axis] - (previous[axis] + previous[size]);
  });
}

describe('alignFrames', () => {
  const frames = [box(10, 20, 30, 40), box(100, 5, 50, 10), box(60, 80, 20, 20)];

  it('aligns to the union of all the frames', () => {
    expect(alignFrames(frames, 'left').map(frame => frame.x)).toEqual([10, 10, 10]);
    expect(alignFrames(frames, 'center').map(frame => frame.x)).toEqual([65, 55, 70]);
    expect(alignFrames(frames, 'right').map(frame => frame.x)).toEqual([120, 100, 130]);
    expect(alignFrames(frames, 'top').map(frame => frame.y)).toEqual([5, 5, 5]);
    expect(alignFrames(frames, 'middle').map(frame => frame.y)).toEqual([32.5, 47.5, 42.5]);
    expect(alignFrames(frames, 'bottom').map(frame => frame.y)).toEqual([60, 90, 80]);
  });

  it('aligns the bounding boxes of rotated frames without changing size or rotation', () => {
    const rotated = [box(0, 0, 100, 40, 30), box(200, 90, 20, 60, -75), box(50, 300, 10, 10, 45)];
    const reference = box(500, 400, 80, 30, 20);
    for (const alignment of alignments) {
      const target = anchorOf[alignment](aabb(reference));
      alignFrames(rotated, alignment, reference).forEach((frame, index) => {
        expect(anchorOf[alignment](aabb(frame))).toBeCloseTo(target);
        expect(frame).toMatchObject({
          width: rotated[index]?.width,
          height: rotated[index]?.height,
          rotation: rotated[index]?.rotation,
        });
      });
    }
  });

  it('only moves along the aligned axis', () => {
    const reference = box(500, 400, 80, 30);
    expect(alignFrames(frames, 'left', reference).map(frame => frame.y)).toEqual([20, 5, 80]);
    expect(alignFrames(frames, 'top', reference).map(frame => frame.x)).toEqual([10, 100, 60]);
  });

  it('keeps the identity of the frames that do not move', () => {
    const aligned = alignFrames(frames, 'left');
    expect(aligned).not.toBe(frames);
    expect(aligned[0]).toBe(frames[0]);
    expect(aligned[1]).not.toBe(frames[1]);
    for (const alignment of alignments) {
      const once = alignFrames([box(0.1, 0.2, 33.3, 7.7, 33), box(9.7, 3.1, 12.1, 5.3)], alignment);
      alignFrames(once, alignment).forEach((frame, index) => expect(frame).toBe(once[index]));
    }
  });

  it('returns an empty list for an empty input', () => {
    expect(alignFrames([], 'left')).toEqual([]);
    expect(alignFrames([], 'left', box(0, 0, 10, 10))).toEqual([]);
  });
});

describe('distributeFrames', () => {
  it('equalizes the space between the outermost frames and keeps the input order', () => {
    const frames = [box(200, 0, 20, 10), box(0, 5, 50, 10), box(60, 9, 30, 10)];
    const distributed = distributeFrames(frames, 'x');
    expect(distributed.map(frame => frame.x)).toEqual([200, 0, 110]);
    expect(distributed.map(frame => frame.y)).toEqual([0, 5, 9]);
    expect(distributed[0]).toBe(frames[0]);
    expect(distributed[1]).toBe(frames[1]);
  });

  it('distributes along the vertical axis', () => {
    const frames = [box(0, 0, 10, 10), box(5, 12, 10, 10), box(9, 90, 10, 10)];
    expect(distributeFrames(frames, 'y').map(frame => frame.y)).toEqual([0, 45, 90]);
  });

  it('uses the bounding boxes of rotated frames', () => {
    const frames = [
      box(0, 0, 100, 40, 30),
      box(150, 10, 60, 20, 80),
      box(260, 30, 40, 40, 45),
      box(500, 0, 90, 10, -20),
    ];
    const distributed = distributeFrames(frames, 'x');
    const [first = NaN, ...others] = gapsAlong('x', distributed);
    expect(others).toHaveLength(2);
    others.forEach(gap => expect(gap).toBeCloseTo(first));
    expect(distributed[0]).toBe(frames[0]);
    expect(distributed[3]).toBe(frames[3]);
    expect(distributed.map(frame => frame.rotation)).toEqual([30, 80, 45, -20]);
  });

  it('allows a negative space when the frames overlap', () => {
    const frames = [box(0, 0, 50, 10), box(5, 0, 50, 10), box(60, 0, 50, 10)];
    const distributed = distributeFrames(frames, 'x');
    expect(distributed.map(frame => frame.x)).toEqual([0, 30, 60]);
    expect(gapsAlong('x', distributed)).toEqual([-20, -20]);
  });

  it('leaves fewer than three frames unchanged without a gap', () => {
    const frames = [box(0, 0, 10, 10), box(50, 0, 10, 10)];
    const distributed = distributeFrames(frames, 'x');
    expect(distributed).toEqual(frames);
    expect(distributed).not.toBe(frames);
    expect(distributeFrames([], 'x')).toEqual([]);
    expect(distributeFrames([], 'x', 5)).toEqual([]);
  });

  it('places every frame after the first one with the given gap', () => {
    const frames = [box(200, 0, 20, 10), box(10, 0, 50, 10), box(60, 0, 30, 10)];
    expect(distributeFrames(frames, 'x', 8).map(frame => frame.x)).toEqual([106, 10, 68]);
    expect(distributeFrames(frames, 'x', 0).map(frame => frame.x)).toEqual([90, 10, 60]);
    expect(distributeFrames(frames, 'x', -5).map(frame => frame.x)).toEqual([80, 10, 55]);
    expect(distributeFrames(frames.slice(1), 'x', 8).map(frame => frame.x)).toEqual([10, 68]);
  });

  it('orders frames that start together by their end', () => {
    const frames = [box(0, 0, 40, 10), box(0, 20, 10, 10), box(100, 0, 10, 10)];
    expect(distributeFrames(frames, 'x', 5).map(frame => frame.x)).toEqual([15, 0, 60]);
  });
});

it('keeps the frame that really reaches the far end, also with frames on top of it', () => {
  const at = (x: number, width: number) => ({ x, y: 0, width, height: 10, rotation: 0 });
  const banner = at(0, 400);
  const badges = [at(20, 40), at(100, 40), at(300, 40)];
  expect(distributeFrames([banner, ...badges], 'x')).toEqual([banner, ...badges]);
  const spread = distributeFrames([at(0, 20), at(50, 200), at(200, 20)], 'x');
  expect(spread.map(({ x }) => x)).toEqual([0, 50, 25]);
});
