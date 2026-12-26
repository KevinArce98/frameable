import { describe, expect, it } from 'vitest';
import { runSnappers, snapToGrid, snapToSpacing } from '../src';
import type { Frame, SnapContext, SnapResult } from '../src';

const ctx: SnapContext = { kind: 'move', threshold: 4, source: 'pointer' };

function box(x: number, y: number, width = 50, height = 50): Frame {
  return { x, y, width, height, rotation: 0 };
}

function transpose(frame: Frame): Frame {
  return { x: frame.y, y: frame.x, width: frame.height, height: frame.width, rotation: 0 };
}

describe('snapToSpacing between two neighbors', () => {
  const neighbors = [box(0, 0), box(200, 10)];

  it('centers the frame and marks both gaps', () => {
    expect(snapToSpacing(neighbors)(box(103, 20), ctx)).toMatchObject({
      frame: box(100, 20),
      guides: [
        { axis: 'x', position: 35, from: 50, to: 100, kind: 'gap' },
        { axis: 'x', position: 40, from: 150, to: 200, kind: 'gap' },
      ],
    });
  });

  it('mirrors on the vertical axis', () => {
    expect(snapToSpacing(neighbors.map(transpose))(box(20, 103), ctx)).toMatchObject({
      frame: box(20, 100),
      guides: [
        { axis: 'y', position: 35, from: 50, to: 100, kind: 'gap' },
        { axis: 'y', position: 40, from: 150, to: 200, kind: 'gap' },
      ],
    });
  });

  it('uses the nearest neighbor on each side', () => {
    const snap = snapToSpacing([box(-300, 0), ...neighbors, box(700, 0)]);
    expect(snap(box(98, 20), ctx)!.frame).toEqual(box(100, 20));
  });

  it('keeps an already centered frame in place with its guides', () => {
    const result = snapToSpacing(neighbors)(box(100, 20), ctx)!;
    expect(result.frame).toEqual(box(100, 20));
    expect(result.guides).toHaveLength(2);
  });
});

describe('snapToSpacing next to an existing gap', () => {
  it('repeats the gap after the previous frames', () => {
    const snap = snapToSpacing([box(0, 0), box(70, 0)]);
    expect(snap(box(143, 0), ctx)).toMatchObject({
      frame: box(140, 0),
      guides: [
        { axis: 'x', position: 25, from: 50, to: 70, kind: 'gap' },
        { axis: 'x', position: 25, from: 120, to: 140, kind: 'gap' },
      ],
    });
  });

  it('repeats the gap before the following frames', () => {
    const snap = snapToSpacing([box(200, 0), box(270, 0)]);
    expect(snap(box(128, 0), ctx)).toMatchObject({
      frame: box(130, 0),
      guides: [
        { axis: 'x', position: 25, from: 180, to: 200, kind: 'gap' },
        { axis: 'x', position: 25, from: 250, to: 270, kind: 'gap' },
      ],
    });
  });

  it('marks every equal gap of the row', () => {
    const snap = snapToSpacing([box(0, 0), box(70, 0), box(210, 0), box(280, 0)]);
    const result = snap(box(141, 0), ctx)!;
    expect(result.frame).toEqual(box(140, 0));
    expect(result.guides.map(({ from, to }) => [from, to])).toEqual([
      [50, 70],
      [120, 140],
      [190, 210],
      [260, 280],
    ]);
  });

  it('names the frames on both sides of each gap, and never the one that moves', () => {
    const row = [box(0, 0), box(70, 0), box(210, 0)];
    const sidesOf = ({ guides }: SnapResult) =>
      guides.map(({ frames = [] }) => frames.map(frame => row.indexOf(frame)));
    expect(sidesOf(snapToSpacing(row)(box(141, 0), ctx)!)).toEqual([[0, 1], [1], [2]]);
    const resizing: SnapContext = { ...ctx, kind: 'resize', handle: 'e' };
    expect(sidesOf(snapToSpacing(row)(box(140, 0, 48), resizing)!)).toEqual([[0, 1], [1], [2]]);
  });

  it('chooses the closest of several placements', () => {
    const snap = snapToSpacing([box(0, 0), box(70, 0), box(216, 0)]);
    expect(snap(box(141, 0), ctx)!.frame.x).toBe(140);
    expect(snap(box(142.5, 0), ctx)!.frame.x).toBe(143);
  });
});

describe('snapToSpacing scope', () => {
  const row = [box(0, 0), box(200, 0)];

  it('snaps both axes independently and places the guides on the final frame', () => {
    const snap = snapToSpacing([...row, box(100, -100), box(100, 104)]);
    const result = snap(box(102, 1), ctx)!;
    expect(result.frame).toEqual(box(100, 2));
    expect(result.guides).toMatchObject([
      { axis: 'x', position: 26, from: 50, to: 100, kind: 'gap' },
      { axis: 'x', position: 26, from: 150, to: 200, kind: 'gap' },
      { axis: 'y', position: 125, from: -50, to: 2, kind: 'gap' },
      { axis: 'y', position: 125, from: 52, to: 104, kind: 'gap' },
    ]);
  });

  it('ignores frames outside the row and frames that overlap the candidate', () => {
    const background = box(-500, -500, 2000, 2000);
    expect(snapToSpacing([...row, background])(box(102, 0), ctx)!.frame.x).toBe(100);
    expect(snapToSpacing([box(0, 0), box(200, 50)])(box(102, 0), ctx)).toBeNull();
    expect(snapToSpacing([box(0, 0), box(140, 0)])(box(100, 0), ctx)).toBeNull();
  });

  it('works on the visual box of rotated frames', () => {
    const upright: Frame = { x: 10, y: -10, width: 30, height: 70, rotation: 90 };
    const result = snapToSpacing([upright, box(200, 0)])(box(104, 0), ctx)!;
    expect(result.frame.x).toBeCloseTo(105, 9);
    expect(result.guides[0]!.from).toBeCloseTo(60, 9);
  });

  it('applies only to pointer moves within the threshold', () => {
    const snap = snapToSpacing(row);
    expect(snap(box(104, 0), ctx)!.frame.x).toBe(100);
    expect(snap(box(105, 0), ctx)).toBeNull();
    expect(snap(box(102, 0), { ...ctx, source: 'keyboard' })).toBeNull();
    expect(snap(box(102, 0), { ...ctx, source: 'programmatic' })).toBeNull();
    expect(snap(box(102, 0), { ...ctx, kind: 'rotate' })).toBeNull();
    expect(snap(box(102, 0), { ...ctx, kind: 'resize' })).toBeNull();
    expect(snapToSpacing([])(box(102, 0), ctx)).toBeNull();
  });
});

describe('snapToSpacing while resizing', () => {
  const resizing = { ...ctx, kind: 'resize' } as const;

  it('matches the gap on the other side of the frame', () => {
    const between = snapToSpacing([box(0, 0), box(300, 0)]);
    const result = between(box(100, 0, 147), { ...resizing, handle: 'e' })!;
    expect(result.frame).toEqual(box(100, 0, 150));
    expect(result.guides).toMatchObject([
      { axis: 'x', position: 25, from: 50, to: 100, kind: 'gap' },
      { axis: 'x', position: 25, from: 250, to: 300, kind: 'gap' },
    ]);
  });

  it('matches a gap between two other frames and keeps the opposite edge', () => {
    const result = snapToSpacing([box(200, 0), box(280, 0)])(box(0, 0, 168), {
      ...resizing,
      handle: 'e',
    })!;
    expect(result.frame).toEqual(box(0, 0, 170));
    expect(result.guides).toHaveLength(2);
    const fromTheLeft = snapToSpacing([box(0, 0), box(80, 0)])(box(163, 0, 137), {
      ...resizing,
      handle: 'w',
    })!;
    expect(fromTheLeft.frame).toEqual(box(160, 0, 140));
  });

  it('leaves equal gaps on an axis that is not being resized alone', () => {
    const between = snapToSpacing([box(0, 0), box(200, 0)]);
    expect(between(box(100, 0), { ...resizing, handle: 's' })).toBeNull();
  });

  it('ignores the opposite gap while resizing from the center', () => {
    const between = snapToSpacing([box(0, 0), box(300, 0)]);
    const modifiers = { shift: false, alt: true, meta: false, ctrl: false };
    expect(between(box(100, 0, 147), { ...resizing, handle: 'e', modifiers })).toBeNull();
  });
});

it('finds the neighbors of a resized frame from where the pointer is, not from an earlier grid', () => {
  const others = [box(0, 0, 26), box(32, 0, 20), box(167, 0, 60)];
  const snap = [snapToGrid(8), snapToSpacing(others)];
  const { frame } = runSnappers(box(58, 3, 106), snap, { ...ctx, kind: 'resize', handle: 'e' });
  expect(frame.x).toBe(58);
  expect(frame.width).toBeCloseTo(103);
});
