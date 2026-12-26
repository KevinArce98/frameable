import { describe, expect, it } from 'vitest';
import {
  HANDLES,
  aabb,
  applyBounds,
  center,
  handlePosition,
  localToSurface,
  runSnappers,
  snapToBounds,
  snapToFrames,
  snapToGrid,
  snapToLines,
} from '../src';
import { HANDLE_DIRECTION } from '../src/geometry';
import { satisfiesConstraints } from '../src/constraints';
import type { Frame, Handle, SnapContext, Snapper } from '../src';

const other: Frame = { x: 200, y: 100, width: 100, height: 100, rotation: 0 };
const moveCtx: SnapContext = { kind: 'move', threshold: 4 };

describe('snapToFrames on move', () => {
  const snap = snapToFrames([other]);

  it('snaps the left edge to a target edge and reports a guide', () => {
    const candidate: Frame = { x: 197, y: 400, width: 50, height: 50, rotation: 0 };
    const result = snap(candidate, moveCtx)!;
    expect(result.frame.x).toBe(200);
    expect(result.frame.y).toBe(400);
    expect(result.guides).toMatchObject([{ axis: 'x', position: 200, from: 100, to: 450 }]);
  });

  it('snaps centers to centers', () => {
    const candidate: Frame = { x: 224, y: 400, width: 50, height: 50, rotation: 0 };
    expect(snap(candidate, moveCtx)!.frame.x).toBe(225);
  });

  it('snaps both axes independently', () => {
    const candidate: Frame = { x: 198, y: 203, width: 50, height: 50, rotation: 0 };
    const result = snap(candidate, moveCtx)!;
    expect(result.frame).toMatchObject({ x: 200, y: 200 });
    expect(result.guides).toHaveLength(2);
  });

  it('passes through outside the threshold', () => {
    expect(snap({ x: 0, y: 0, width: 50, height: 50, rotation: 0 }, moveCtx)).toBeNull();
  });

  it('can restrict targets to edges only', () => {
    const edgesOnly = snapToFrames([other], { centers: false });
    expect(edgesOnly({ x: 224, y: 400, width: 50, height: 50, rotation: 0 }, moveCtx)).toBeNull();
  });
});

describe('snapToFrames guides', () => {
  it('spans every frame aligned at the snapped position', () => {
    const above: Frame = { x: 200, y: 0, width: 40, height: 30, rotation: 0 };
    const snap = snapToFrames([other, above]);
    const candidate: Frame = { x: 198, y: 400, width: 50, height: 50, rotation: 0 };
    const result = snap(candidate, moveCtx)!;
    expect(result.guides).toMatchObject([{ axis: 'x', position: 200, from: 0, to: 450 }]);
  });

  it('names the frames that it aligns with, as they were passed', () => {
    const above: Frame = { x: 200, y: 0, width: 40, height: 30, rotation: 0 };
    const far: Frame = { x: 900, y: 0, width: 40, height: 30, rotation: 0 };
    const snap = snapToFrames([other, above, far]);
    const moved = snap({ x: 198, y: 399, width: 50, height: 50, rotation: 0 }, moveCtx)!;
    expect(moved.guides[0]?.frames?.map(frame => [other, above, far].indexOf(frame))).toEqual([
      0, 1,
    ]);
    const resizing: SnapContext = { kind: 'resize', handle: 'se', threshold: 4 };
    const resized = snap({ x: 20, y: 60, width: 179, height: 41, rotation: 0 }, resizing)!;
    expect(resized.guides).toMatchObject([
      { axis: 'x', position: 200, frames: [other, above] },
      { axis: 'y', position: 100, frames: [other] },
    ]);
  });

  it('names a frame without a size once', () => {
    const dot: Frame = { x: 200, y: 0, width: 0, height: 0, rotation: 0 };
    const candidate: Frame = { x: 198, y: 400, width: 50, height: 50, rotation: 0 };
    expect(snapToFrames([dot])(candidate, moveCtx)!.guides[0]?.frames).toEqual([dot]);
  });

  it('names no frame for a line, and the bounds for the bounds', () => {
    const candidate: Frame = { x: 198, y: 400, width: 50, height: 50, rotation: 0 };
    const line = snapToLines([{ axis: 'x', position: 200 }])(candidate, moveCtx)!;
    expect(line.guides).toEqual([{ axis: 'x', position: 200 }]);
    const inside = snapToBounds(other)({ ...candidate, y: 100 }, moveCtx)!;
    for (const { frames } of inside.guides) expect(frames).toEqual([other]);
    expect(inside.guides[0]?.frames?.[0]).toBe(other);
  });
});

describe('snapToFrames on resize', () => {
  const snap = snapToFrames([other]);

  it('moves only the dragged edge', () => {
    const candidate: Frame = { x: 20, y: 120, width: 177, height: 40, rotation: 0 };
    const result = snap(candidate, { kind: 'resize', handle: 'e', threshold: 4 })!;
    expect(result.frame).toMatchObject({ x: 20, width: 180, height: 40 });
  });

  it('adjusts origin when snapping a west edge', () => {
    const candidate: Frame = { x: 303, y: 120, width: 100, height: 40, rotation: 0 };
    const result = snap(candidate, { kind: 'resize', handle: 'w', threshold: 4 })!;
    expect(result.frame).toMatchObject({ x: 300, width: 103 });
  });

  it('ignores rotation', () => {
    expect(snap(other, { kind: 'rotate', threshold: 4 })).toBeNull();
  });
});

describe('snapToFrames modifiers and source', () => {
  const snap = snapToFrames([other]);

  it('does not snap keyboard transactions', () => {
    const candidate: Frame = { x: 197, y: 400, width: 50, height: 50, rotation: 0 };
    expect(snap(candidate, { ...moveCtx, source: 'keyboard' })).toBeNull();
  });
});

describe('snapToBounds', () => {
  const bounds: Frame = { x: 0, y: 0, width: 400, height: 300, rotation: 0 };
  const snap = snapToBounds(bounds);

  it('snaps a moved frame to the edges with guides along the whole bounds', () => {
    const candidate: Frame = { x: 347, y: 2, width: 50, height: 50, rotation: 0 };
    expect(snap(candidate, moveCtx)).toMatchObject({
      frame: { ...candidate, x: 350, y: 0 },
      guides: [
        { axis: 'x', position: 400, from: 0, to: 300 },
        { axis: 'y', position: 0, from: 0, to: 400 },
      ],
    });
  });

  it('keeps the guide on the bounds when the frame sticks out', () => {
    const candidate: Frame = { x: 2, y: 280, width: 50, height: 90, rotation: 0 };
    expect(snap(candidate, moveCtx)!.guides).toMatchObject([
      { axis: 'x', position: 0, from: 0, to: 300 },
    ]);
  });

  it('snaps the center and lets each kind of target be turned off', () => {
    const centered: Frame = { x: 173, y: 90, width: 50, height: 50, rotation: 0 };
    const flush: Frame = { x: 3, y: 90, width: 50, height: 50, rotation: 0 };
    const edgesOnly = snapToBounds(bounds, { centers: false });
    const centersOnly = snapToBounds(bounds, { edges: false });
    expect(snap(centered, moveCtx)!.frame.x).toBe(175);
    expect(centersOnly(centered, moveCtx)!.frame.x).toBe(175);
    expect(edgesOnly(centered, moveCtx)).toBeNull();
    expect(edgesOnly(flush, moveCtx)!.frame.x).toBe(0);
    expect(centersOnly(flush, moveCtx)).toBeNull();
  });

  it('snaps the dragged corner on resize', () => {
    const candidate: Frame = { x: 100, y: 100, width: 297, height: 52, rotation: 0 };
    expect(snap(candidate, { kind: 'resize', handle: 'se', threshold: 4 })).toMatchObject({
      frame: { ...candidate, width: 300, height: 50 },
      guides: [
        { axis: 'x', position: 400, from: 0, to: 300 },
        { axis: 'y', position: 150, from: 0, to: 400 },
      ],
    });
  });

  it('snaps with the pointer and not with the keyboard', () => {
    const candidate: Frame = { x: 3, y: 90, width: 50, height: 50, rotation: 0 };
    expect(snap(candidate, { ...moveCtx, source: 'pointer' })!.frame.x).toBe(0);
    expect(snap(candidate, { ...moveCtx, source: 'keyboard' })).toBeNull();
  });

  it('never snaps to an undefined position of infinite bounds', () => {
    const endless: Frame = { x: -Infinity, y: 0, width: Infinity, height: 300, rotation: 0 };
    const candidate: Frame = { x: 3, y: 2, width: 50, height: 50, rotation: 0 };
    expect(snapToBounds(endless)(candidate, moveCtx)!.frame).toEqual({ ...candidate, y: 0 });
  });
});

describe('snapToGrid on resize', () => {
  const opposite: Record<Handle, Handle> = {
    n: 's',
    ne: 'sw',
    e: 'w',
    se: 'nw',
    s: 'n',
    sw: 'ne',
    w: 'e',
    nw: 'se',
  };
  const snap = snapToGrid(24);
  const alt = { shift: false, alt: true, meta: false, ctrl: false };

  const offLine = (position: number) => Math.abs(position / 24 - Math.round(position / 24)) * 24;

  it('puts the dragged edge on a line and keeps the other one', () => {
    const candidate: Frame = { x: 87, y: 100, width: 113, height: 50, rotation: 0 };
    const result = snap(candidate, { kind: 'resize', handle: 'w', threshold: 4 });
    expect(result?.frame).toEqual({ x: 96, y: 100, width: 104, height: 50, rotation: 0 });
  });

  for (const handle of HANDLES) {
    const [hx, hy] = HANDLE_DIRECTION[handle];
    const turned = (rotation: number): Frame => ({
      x: 87,
      y: 103,
      width: 113,
      height: 53,
      rotation,
    });

    it.each([false, true])(`puts what handle ${handle} moves on lines, with alt %s`, isAlt => {
      for (const candidate of [0, 90, -90, 180].map(turned)) {
        const modifiers = { ...alt, alt: isAlt };
        const ctx = { kind: 'resize', handle, threshold: 4, modifiers } as const;
        const frame = snap(candidate, ctx)?.frame ?? candidate;
        const anchor = (of: Frame) => (isAlt ? center(of) : handlePosition(of, opposite[handle]));
        expect(anchor(frame).x).toBeCloseTo(anchor(candidate).x, 9);
        expect(anchor(frame).y).toBeCloseTo(anchor(candidate).y, 9);
        expect(frame.width === candidate.width).toBe(hx === 0);
        expect(frame.height === candidate.height).toBe(hy === 0);
        const [before, after] = [handlePosition(candidate, handle), handlePosition(frame, handle)];
        for (const axis of ['x', 'y'] as const)
          if (Math.abs(before[axis] - after[axis]) > 1e-9)
            expect(offLine(after[axis])).toBeCloseTo(0);
      }
    });

    it(`rounds the size of a tilted frame with handle ${handle}`, () => {
      for (const candidate of [30, -135].map(turned)) {
        const frame = snap(candidate, { kind: 'resize', handle, threshold: 4 })?.frame ?? candidate;
        expect(frame.width).toBe(hx === 0 ? 113 : 120);
        expect(frame.height).toBe(hy === 0 ? 53 : 48);
        const [before, after] = [candidate, frame].map(of => handlePosition(of, opposite[handle]));
        expect(after?.x).toBeCloseTo(before?.x ?? NaN, 9);
        expect(after?.y).toBeCloseTo(before?.y ?? NaN, 9);
      }
    });
  }

  it('stops at the first line that leaves something of the frame', () => {
    const candidate: Frame = { x: 197, y: 100, width: 3, height: 50, rotation: 0 };
    const ctx = { kind: 'resize', handle: 'w', threshold: 4 } as const;
    expect(snap(candidate, ctx)?.frame).toMatchObject({ x: 192, width: 8 });
    expect(snap({ ...candidate, x: 189 }, ctx)?.frame).toMatchObject({ x: 168, width: 24 });
  });

  it('starts at an origin, when moving and resizing', () => {
    const artboard = snapToGrid(24, { origin: { x: 5, y: 3 } });
    const candidate: Frame = { x: 30, y: 24, width: 50, height: 50, rotation: 0 };
    expect(artboard(candidate, { kind: 'move', threshold: 4 })?.frame).toMatchObject({
      x: 29,
      y: 27,
    });
    const ctx = { kind: 'resize', handle: 'e', threshold: 4 } as const;
    expect(artboard(candidate, ctx)?.frame).toEqual({ ...candidate, width: 47 });
  });

  it('puts the visible box of a turned frame on the lines when it moves', () => {
    const label: Frame = { x: 10, y: 10, width: 100, height: 40, rotation: 90 };
    const box = aabb(snap(label, { kind: 'move', threshold: 4 })?.frame ?? label);
    expect([offLine(box.x), offLine(box.y)]).toEqual([0, 0]);
  });

  it('rounds both dimensions in place without a handle', () => {
    const candidate: Frame = { x: 87, y: 103, width: 113, height: 53, rotation: 30 };
    const result = snap(candidate, { kind: 'resize', threshold: 4 })!;
    expect(result.frame).toEqual({ ...candidate, width: 120, height: 48 });
  });
});

describe('snapToGrid on resize with a locked ratio', () => {
  const snap = snapToGrid(24);
  const ctx: SnapContext = { kind: 'resize', threshold: 4, aspectRatio: 2 };
  const candidate: Frame = { x: 87, y: 103, width: 113, height: 56.5, rotation: 0 };

  it('rounds the width and derives the height for sides and corners', () => {
    expect(snap(candidate, { ...ctx, handle: 'se' })!.frame).toEqual({
      ...candidate,
      width: 105,
      height: 52.5,
    });
    expect(snap(candidate, { ...ctx, handle: 'e' })!.frame).toEqual({
      ...candidate,
      y: 103 + (56.5 - 52.5) / 2,
      width: 105,
      height: 52.5,
    });
  });

  it('rounds the height and derives the width for vertical handles', () => {
    expect(snap(candidate, { ...ctx, handle: 's' })!.frame).toEqual({
      ...candidate,
      x: 78.5,
      width: 130,
      height: 65,
    });
  });

  it('derives the height without a handle', () => {
    expect(snap(candidate, ctx)!.frame).toEqual({ ...candidate, width: 120, height: 60 });
  });

  it('ignores a ratio that cannot be kept', () => {
    for (const aspectRatio of [0, -1, NaN, Infinity])
      expect(snap(candidate, { ...ctx, aspectRatio, handle: 'se' })!.frame).toEqual({
        ...candidate,
        width: 105,
        height: 65,
      });
  });

  for (const handle of HANDLES) {
    it(`keeps the ratio and the anchor for handle ${handle}`, () => {
      const [hx, hy] = HANDLE_DIRECTION[handle];
      for (const rotation of [0, 30, 90, -135]) {
        for (const alt of [false, true]) {
          const rotated = { ...candidate, rotation };
          const [ax, ay] = alt ? [0, 0] : [-hx, -hy];
          const anchorOf = (frame: Frame) =>
            localToSurface(frame, { x: (ax * frame.width) / 2, y: (ay * frame.height) / 2 });
          const modifiers = { shift: true, alt, meta: false, ctrl: false };
          const { frame } = snap(rotated, { ...ctx, handle, modifiers })!;
          expect(frame.width / frame.height).toBeCloseTo(2);
          if (rotation % 90 !== 0) expect(frame.width).toBe(hx === 0 ? 96 : 120);
          else expect(Math.abs(frame.width - rotated.width)).toBeLessThanOrEqual(48);
          expect(anchorOf(frame).x).toBeCloseTo(anchorOf(rotated).x, 9);
          expect(anchorOf(frame).y).toBeCloseTo(anchorOf(rotated).y, 9);
        }
      }
    });
  }
});

describe('satisfiesConstraints', () => {
  const frame: Frame = { x: 0, y: 0, width: 100, height: 50, rotation: 0 };

  it('checks size limits', () => {
    expect(satisfiesConstraints(frame, { minWidth: 120 })).toBe(false);
    expect(satisfiesConstraints(frame, { minWidth: 100, maxHeight: 50 })).toBe(true);
  });

  it('checks bounds and a locked ratio', () => {
    expect(
      satisfiesConstraints(frame, { bounds: { x: 0, y: 0, width: 80, height: 80, rotation: 0 } })
    ).toBe(false);
    expect(satisfiesConstraints(frame, undefined, 2)).toBe(true);
    expect(satisfiesConstraints(frame, undefined, 1)).toBe(false);
  });

  it('accepts any frame inside infinite bounds', () => {
    const endless: Frame = { x: -Infinity, y: 0, width: Infinity, height: Infinity, rotation: 0 };
    expect(satisfiesConstraints(frame, { bounds: endless })).toBe(true);
  });

  describe('with noisy coordinates', () => {
    const bounds: Frame = { x: 0.1, y: 0.1, width: 300.2, height: 200.2, rotation: 0 };
    const flushFrames = Array.from({ length: 360 }, (_, step) =>
      applyBounds(
        {
          x: 500 + step / 7,
          y: -500 - step / 3,
          width: 60 + step / 11,
          height: 40 + step / 13,
          rotation: step,
        },
        bounds
      )
    );

    it('accepts every frame that lands flush on a bounds edge', () => {
      const rejected = flushFrames.filter(flush => !satisfiesConstraints(flush, { bounds }));
      expect(rejected).toEqual([]);
    });

    it('tolerates tiny overflows and rejects visible ones', () => {
      for (const flush of flushFrames) {
        expect(satisfiesConstraints({ ...flush, x: flush.x + 1e-7 }, { bounds })).toBe(true);
        expect(satisfiesConstraints({ ...flush, x: flush.x + 1e-3 }, { bounds })).toBe(false);
      }
    });
  });
});

describe('runSnappers guides', () => {
  const candidate: Frame = { x: 197, y: 97, width: 50, height: 50, rotation: 0 };
  const nudge =
    (offset: Partial<Pick<Frame, 'x' | 'y' | 'width'>>): Snapper =>
    frame => ({
      frame: {
        ...frame,
        x: frame.x + (offset.x ?? 0),
        y: frame.y + (offset.y ?? 0),
        width: frame.width + (offset.width ?? 0),
      },
      guides: [],
    });
  const axesAfter = (later: Snapper) =>
    runSnappers(candidate, [snapToFrames([other]), later], moveCtx).guides.map(({ axis }) => axis);

  it('keeps the guides of earlier snappers while they still apply', () => {
    expect(axesAfter(nudge({}))).toEqual(['x', 'y']);
    expect(axesAfter(() => null)).toEqual(['x', 'y']);
  });

  it('drops earlier guides only on the axis a later snapper changes', () => {
    expect(axesAfter(nudge({ x: 1.5 }))).toEqual(['y']);
    expect(axesAfter(nudge({ y: -2 }))).toEqual(['x']);
    expect(axesAfter(nudge({ width: 3 }))).toEqual(['y']);
  });
});

describe('several snappers', () => {
  const at = (x: number): Frame => ({ x, y: 1000, width: 40, height: 40, rotation: 0 });

  it('measure from the frame before any of them, so pulls do not add up', () => {
    const chain = [snapToFrames([at(103)]), snapToFrames([at(106)]), snapToFrames([at(109)])];
    expect(runSnappers(at(100), chain, moveCtx).frame.x).toBe(103);
  });

  it('reach a frame between the lines of a grid', () => {
    const chain = [snapToGrid(24), snapToFrames([at(111)], { centers: false })];
    expect(runSnappers(at(109), chain, moveCtx).frame.x).toBe(111);
    expect(runSnappers(at(104), chain, moveCtx).frame.x).toBe(96);
    const resizing: SnapContext = { kind: 'resize', handle: 'e', threshold: 4 };
    const edge = [snapToGrid(24), snapToFrames([at(155)], { centers: false })];
    const { width } = runSnappers({ ...at(100), width: 52 }, edge, resizing).frame;
    expect(width).toBe(55);
  });
});

describe('a grid before other snappers', () => {
  const frame: Frame = { x: 0, y: 0, width: 60, height: 60, rotation: 0 };
  const beside: Frame = { x: 100, y: 300, width: 50, height: 50, rotation: 0 };
  const pulledTo = (width: number, height = 61) =>
    runSnappers({ ...frame, width, height }, [snapToGrid(8), snapToFrames([beside])], {
      kind: 'resize',
      handle: 'se',
      threshold: 4,
      initial: frame,
    });

  it.each([97, 99, 100, 101, 103])('lets a target win at a width of %i', width => {
    const { frame: resized, guides } = pulledTo(width);
    expect(resized.width).toBe(100);
    expect(resized.height).toBe(64);
    expect(guides).toHaveLength(1);
  });

  it('keeps the grid far from the targets', () => {
    expect(pulledTo(90).frame).toMatchObject({ width: 88, height: 64 });
  });

  it.each(
    (['se', 'sw', 'ne', 'nw'] as const).flatMap(handle =>
      [0, 90, 180, 270].map(rotation => ({ handle, rotation }))
    )
  )('keeps the grid on the side that no target pulls: %o', ({ handle, rotation }) => {
    const turned = { ...frame, y: 3, rotation, width: 61, height: 102 };
    const before = aabb(turned);
    const right = before.x + before.width;
    const lines = [before.x, right].map(position => ({ axis: 'x' as const, position }));
    const snap = [snapToGrid(8), snapToLines(lines)];
    const resized = runSnappers(turned, snap, { kind: 'resize', handle, threshold: 4 }).frame;
    const { x, y, width, height } = aabb(resized);
    expect(x).toBeCloseTo(before.x);
    expect(x + width).toBeCloseTo(right);
    const onGrid = [y, y + height].filter(side => Math.abs(side / 8 - Math.round(side / 8)) < 1e-9);
    expect(onGrid).toHaveLength(1);
  });
});
