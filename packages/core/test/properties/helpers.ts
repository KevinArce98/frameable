import * as fc from 'fast-check';
import { expect } from 'vitest';
import { HANDLES, aabb, center, corners, handlePosition } from '../../src';
import type { Frame, Handle, Point } from '../../src';

type Arbitraries<Values> = { [Key in keyof Values]: fc.Arbitrary<Values[Key]> };

type Check<Values extends unknown[]> = (
  ...values: [...Values, fc.PredicateExecutionContext]
) => void;

export function forAll<Values extends [unknown, ...unknown[]]>(
  ...property: [...Arbitraries<Values>, check: Check<Values>]
): Promise<void> {
  return fc.assert(fc.property(...property));
}

export function expectSamePoint(actual: Point, expected: Point, tolerance = 1e-5) {
  expect(Math.abs(actual.x - expected.x)).toBeLessThan(tolerance);
  expect(Math.abs(actual.y - expected.y)).toBeLessThan(tolerance);
}

export function expectSameCorners(actual: Frame, expected: Frame, tolerance = 1e-3) {
  const wanted = corners(expected);
  corners(actual).forEach((corner, index) => expectSamePoint(corner, wanted[index]!, tolerance));
}

export function anchorOf(frame: Frame, handle: Handle, fromCenter = false): Point {
  const opposite = HANDLES[(HANDLES.indexOf(handle) + 4) % HANDLES.length]!;
  return fromCenter ? center(frame) : handlePosition(frame, opposite);
}

export function roomAround(frame: Frame, slack: Pick<Frame, 'width' | 'height'>): Frame {
  const { x, y, width, height } = aabb(frame);
  return {
    x: x - slack.width / 10,
    y: y - slack.height / 10,
    width: width + slack.width / 3,
    height: height + slack.height / 3,
    rotation: 0,
  };
}
