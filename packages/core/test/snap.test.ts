import { describe, expect, it } from 'vitest';
import {
  HANDLES,
  applyBounds,
  center,
  handlePosition,
  localToSurface,
  runSnappers,
  snapToBounds,
  snapToFrames,
  snapToGrid,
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
    expect(result.guides).toEqual([{ axis: 'x', position: 200, from: 100, to: 450 }]);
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
    expect(result.guides).toEqual([{ axis: 'x', position: 200, from: 0, to: 450 }]);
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
    expect(snap(candidate, moveCtx)).toEqual({
      frame: { ...candidate, x: 350, y: 0 },
      guides: [
        { axis: 'x', position: 400, from: 0, to: 300 },
        { axis: 'y', position: 0, from: 0, to: 400 },
      ],
    });
  });

  it('keeps the guide on the bounds when the frame sticks out', () => {
    const candidate: Frame = { x: 2, y: 280, width: 50, height: 90, rotation: 0 };
    expect(snap(candidate, moveCtx)!.guides).toEqual([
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
    expect(snap(candidate, { kind: 'resize', handle: 'se', threshold: 4 })).toEqual({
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

  it('keeps the east edge fixed when the west handle is dragged', () => {
    const candidate: Frame = { x: 87, y: 100, width: 113, height: 50, rotation: 0 };
    const result = snap(candidate, { kind: 'resize', handle: 'w', threshold: 4 })!;
    expect(result.frame).toEqual({ x: 80, y: 100, width: 120, height: 50, rotation: 0 });
  });

  for (const handle of HANDLES) {
    const [hx, hy] = HANDLE_DIRECTION[handle];
    const rotated = [0, 30, 90, -135].map((rotation): Frame => ({
      x: 87,
      y: 103,
      width: 113,
      height: 53,
      rotation,
    }));

    it(`rounds only what handle ${handle} controls and keeps its anchor`, () => {
      for (const candidate of rotated) {
        const { frame } = snap(candidate, { kind: 'resize', handle, threshold: 4 })!;
        expect(frame.width).toBe(hx === 0 ? 113 : 120);
        expect(frame.height).toBe(hy === 0 ? 53 : 48);
        const before = handlePosition(candidate, opposite[handle]);
        const after = handlePosition(frame, opposite[handle]);
        expect(after.x).toBeCloseTo(before.x, 9);
        expect(after.y).toBeCloseTo(before.y, 9);
      }
    });

    it(`keeps the center for handle ${handle} with alt`, () => {
      for (const candidate of rotated) {
        const { frame } = snap(candidate, {
          kind: 'resize',
          handle,
          threshold: 4,
          modifiers: alt,
        })!;
        expect(frame.width).toBe(hx === 0 ? 113 : 120);
        expect(frame.height).toBe(hy === 0 ? 53 : 48);
        expect(center(frame).x).toBeCloseTo(center(candidate).x, 9);
        expect(center(frame).y).toBeCloseTo(center(candidate).y, 9);
      }
    });
  }

  it('never goes below one grid cell', () => {
    const candidate: Frame = { x: 197, y: 100, width: 3, height: 50, rotation: 0 };
    const result = snap(candidate, { kind: 'resize', handle: 'w', threshold: 4 })!;
    expect(result.frame).toEqual({ x: 176, y: 100, width: 24, height: 50, rotation: 0 });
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
      width: 120,
      height: 60,
    });
    expect(snap(candidate, { ...ctx, handle: 'e' })!.frame).toEqual({
      ...candidate,
      y: 101.25,
      width: 120,
      height: 60,
    });
  });

  it('rounds the height and derives the width for vertical handles', () => {
    expect(snap(candidate, { ...ctx, handle: 's' })!.frame).toEqual({
      ...candidate,
      x: 95.5,
      width: 96,
      height: 48,
    });
  });

  it('derives the height without a handle', () => {
    expect(snap(candidate, ctx)!.frame).toEqual({ ...candidate, width: 120, height: 60 });
  });

  it('ignores a ratio that cannot be kept', () => {
    for (const aspectRatio of [0, -1, NaN, Infinity])
      expect(snap(candidate, { ...ctx, aspectRatio, handle: 'se' })!.frame).toEqual({
        ...candidate,
        width: 120,
        height: 48,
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
          expect(frame.width).toBe(hx === 0 ? 96 : 120);
          expect(frame.height).toBe(hx === 0 ? 48 : 60);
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
