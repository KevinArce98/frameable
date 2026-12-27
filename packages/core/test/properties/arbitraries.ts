import * as fc from 'fast-check';
import { HANDLES } from '../../src';
import type { Frame, Point, Viewport } from '../../src';

const tenths = (min: number, max: number) =>
  fc.integer({ min: min * 10, max: max * 10 }).map(value => value / 10);

const coordinate = tenths(-1000, 1000);
const length = tenths(1, 500);
const slant = tenths(-40, 40);
const box = { x: coordinate, y: coordinate, width: length, height: length };

export const angles = fc.oneof(fc.constantFrom(-90, 0, 45, 90, 180), tenths(-180, 180));

export const points: fc.Arbitrary<Point> = fc.record({ x: coordinate, y: coordinate });

export const sizes = fc.record({ width: length, height: length });

export const handles = fc.constantFrom(...HANDLES);

export const uprightFrames: fc.Arbitrary<Frame> = fc.record({ ...box, rotation: fc.constant(0) });

export const turnedFrames: fc.Arbitrary<Frame> = fc.record({ ...box, rotation: angles });

export const anyFrames: fc.Arbitrary<Frame> = fc.record(
  {
    ...box,
    rotation: angles,
    skewX: slant,
    skewY: slant,
    flipX: fc.boolean(),
    flipY: fc.boolean(),
  },
  { requiredKeys: ['x', 'y', 'width', 'height', 'rotation'] }
);

export const viewports: fc.Arbitrary<Required<Viewport>> = fc.record({
  zoom: tenths(0.1, 8),
  pan: points,
});
