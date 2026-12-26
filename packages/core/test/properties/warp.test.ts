import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CORNERS, center, moveCorner, warpedCorners } from '../../src';
import type { Frame, Point, Warp } from '../../src';
import { warpMatrix3d } from '../../src/warp';
import { points, uprightFrames } from './arbitraries';
import { expectSamePoint, forAll } from './helpers';

const FOLDED = 0.02;

const shares = fc.integer({ min: -30, max: 30 }).map(percent => percent / 100);
const offsets = fc.record({ x: shares, y: shares });
const warps: fc.Arbitrary<Warp> = fc.record(
  { nw: offsets, ne: offsets, se: offsets, sw: offsets },
  { requiredKeys: [] }
);

function sharpestTurn(frame: Frame, warp: Warp): number {
  const quad = warpedCorners(frame, warp);
  const turns = quad.map((corner, index) => {
    const before = quad[(index + 3) % 4]!;
    const after = quad[(index + 1) % 4]!;
    return (
      (corner.x - before.x) * (after.y - corner.y) - (corner.y - before.y) * (after.x - corner.x)
    );
  });
  return Math.min(...turns) / (frame.width * frame.height);
}

function drawnAt(frame: Frame, warp: Warp, { x, y }: Point): Point {
  const entries = /matrix3d\((.*)\)/.exec(warpMatrix3d(frame, warp) ?? '')?.[1];
  const m = entries!.split(',').map(Number);
  const row = (first: number) => m[first]! * x + m[first + 4]! * y + m[first + 12]!;
  const middle = center(frame);
  return { x: row(0) / row(3) + middle.x, y: row(1) / row(3) + middle.y };
}

describe('any warp', () => {
  it('moves one corner and never folds', () =>
    forAll(
      uprightFrames,
      warps,
      fc.constantFrom(...CORNERS),
      points,
      (frame, warp, corner, delta) => {
        fc.pre(sharpestTurn(frame, warp) > FOLDED);
        const moved = moveCorner(frame, warp, corner, delta);
        expect({ ...moved, [corner]: undefined }).toEqual({ ...warp, [corner]: undefined });
        expect(sharpestTurn(frame, moved)).toBeGreaterThan(FOLDED - 1e-6);
      }
    ));

  it('is drawn with its corners where warpedCorners puts them', () =>
    forAll(uprightFrames, warps, (frame, warp) => {
      fc.pre(sharpestTurn(frame, warp) > FOLDED);
      const { width, height } = frame;
      const [nw, ne, se, sw] = warpedCorners(frame, warp);
      expectSamePoint(drawnAt(frame, warp, { x: -width / 2, y: -height / 2 }), nw, 1e-4);
      expectSamePoint(drawnAt(frame, warp, { x: width / 2, y: -height / 2 }), ne, 1e-4);
      expectSamePoint(drawnAt(frame, warp, { x: width / 2, y: height / 2 }), se, 1e-4);
      expectSamePoint(drawnAt(frame, warp, { x: -width / 2, y: height / 2 }), sw, 1e-4);
    }));
});
