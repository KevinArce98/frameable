import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  aabb,
  runSnappers,
  snapToBounds,
  snapToFrames,
  snapToGrid,
  snapToLines,
  snapToSizes,
  snapToSpacing,
} from '../../src';
import type { Frame, SnapContext, Snapper } from '../../src';
import { anyFrames, handles, points, turnedFrames } from './arbitraries';
import { anchorOf, expectSamePoint, forAll } from './helpers';

const THRESHOLD = 8;
const moving: SnapContext = { kind: 'move', threshold: THRESHOLD, source: 'pointer' };

const others = fc.array(turnedFrames, { minLength: 1, maxLength: 5 });

const linesAt = ({ x, y }: Frame) => [
  { axis: 'x' as const, position: x },
  { axis: 'y' as const, position: y },
];

const snappers: [string, (frames: readonly Frame[]) => Snapper][] = [
  ['snapToFrames', frames => snapToFrames(frames)],
  ['snapToSpacing', frames => snapToSpacing(frames)],
  ['snapToSizes', frames => snapToSizes(frames)],
  ['snapToBounds', frames => snapToBounds(frames[0]!)],
  ['snapToLines', frames => snapToLines(frames.flatMap(linesAt))],
];

describe.each(snappers)('%s', (_, create) => {
  it('moves a frame no further than the threshold, and only once', () =>
    forAll(anyFrames, others, (frame, frames) => {
      const snapped = runSnappers(frame, create(frames), moving).frame;
      expectSamePoint(snapped, frame, THRESHOLD + 1e-6);
      expectSamePoint(runSnappers(snapped, create(frames), moving).frame, snapped);
    }));

  it('resizes a frame without moving its anchor', () =>
    forAll(anyFrames, others, handles, fc.boolean(), (frame, frames, handle, alt) => {
      const modifiers = { alt, shift: false, meta: false, ctrl: false };
      const ctx: SnapContext = { ...moving, kind: 'resize', handle, modifiers };
      const { frame: snapped } = runSnappers(frame, create(frames), ctx);
      expectSamePoint(anchorOf(snapped, handle, alt), anchorOf(frame, handle, alt));
      expect(Math.min(snapped.width, snapped.height)).toBeGreaterThan(0);
      expect(Math.abs(snapped.width - frame.width)).toBeLessThanOrEqual(4 * THRESHOLD + 1e-6);
      expect(Math.abs(snapped.height - frame.height)).toBeLessThanOrEqual(4 * THRESHOLD + 1e-6);
    }));
});

it('snapToGrid puts the box of any frame on two lines', () =>
  forAll(anyFrames, fc.integer({ min: 1, max: 60 }), points, (frame, step, origin) => {
    const { x, y } = aabb(runSnappers(frame, snapToGrid(step, { origin }), moving).frame);
    const distanceToLine = (offset: number) => Math.abs(offset - Math.round(offset / step) * step);
    expect(distanceToLine(x - origin.x)).toBeLessThan(1e-6);
    expect(distanceToLine(y - origin.y)).toBeLessThan(1e-6);
  }));
